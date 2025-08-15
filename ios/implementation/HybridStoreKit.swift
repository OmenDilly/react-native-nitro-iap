import Foundation
import StoreKit
import NitroModules

class HybridStoreKit: HybridStoreKitSpec {
    private var txStreamTask: Task<Void, Never>?

    func getProducts(ids: [StringHolder]) throws -> Promise<[SKProduct]> {
        return Promise.async {
            // Sanitize input: trim, deduplicate, skip empties
            let cleaned = Array(Set(ids
                .map { $0.value.trimmingCharacters(in: .whitespacesAndNewlines) }
                .filter { !$0.isEmpty }
            ))
            if cleaned.isEmpty { return [] }

            do {
                let products = try await Product.products(for: cleaned)
                let mapped = products.map { p in
                    let currencyCode: String
                    if #available(iOS 16.0, *) {
                        currencyCode = Locale.current.currency?.identifier ?? Locale.current.currencyCode ?? ""
                    } else {
                        currencyCode = Locale.current.currencyCode ?? ""
                    }
                    return SKProduct(
                        id: p.id,
                        type: self.mapType(p.type),
                        title: p.displayName,
                        description: p.description,
                        price: p.displayPrice,
                        currencyCode: currencyCode
                    )
                }
                // Stable sort for deterministic UI
                return mapped.sorted { a, b in
                    let c = a.title.localizedCaseInsensitiveCompare(b.title)
                    if c == .orderedSame { return a.id < b.id }
                    return c == .orderedAscending
                }
            } catch {
                throw NSError(
                    domain: "StoreKit",
                    code: -1,
                    userInfo: [NSLocalizedDescriptionKey: "Failed to load products: \(error.localizedDescription)"]
                )
            }
        }
    }

    func beginRefundRequest(id: String) throws -> Promise<RefundRequestStatus> {
        return Promise.async {
            // Fallback approach: Open Manage Subscriptions page where user can request a refund.
            guard let url = URL(string: "https://apps.apple.com/account/subscriptions") else {
                return .error
            }
            await MainActor.run {
                UIApplication.shared.open(url)
            }
            return .success
        }
    }

    func showManageSubscriptions() throws -> Promise<Void> {
        return Promise.async {
            if #available(iOS 15.0, *) {
                if let scene = UIApplication.shared.connectedScenes.first as? UIWindowScene {
                    try await AppStore.showManageSubscriptions(in: scene)
                    return ()
                }
            }
            // Fallback URL if API not available or no scene
            if let url = URL(string: "https://apps.apple.com/account/subscriptions") {
                await MainActor.run {
                    UIApplication.shared.open(url)
                }
            }
            return ()
        }
    }

    func presentCodeRedemptionSheet() throws -> Promise<Void> {
        return Promise.async {
            if #available(iOS 16.0, *) {
                if let scene = UIApplication.shared.connectedScenes.first as? UIWindowScene {
                    try await AppStore.presentOfferCodeRedeemSheet(in: scene)
                    return ()
                }
            }
            // Fallback for iOS 14
            if #available(iOS 14.0, *) {
                await MainActor.run {
                    #if !targetEnvironment(macCatalyst)
                    SKPaymentQueue.default().presentCodeRedemptionSheet()
                    #endif
                }
            }
            return ()
        }
    }

    func purchase(id: String) throws -> Promise<PurchaseResult> {
        return Promise.async {
            do {
                guard let product = try await Product.products(for: [id]).first else {
                    return PurchaseResult(
                        id: UUID().uuidString,
                        productId: id,
                        state: .failed,
                        transactionDate: 0,
                        transactionId: nil,
                        originalTransactionId: nil,
                        errorCode: "PRODUCT_NOT_FOUND",
                        errorMessage: "Product \(id) not found"
                    )
                }

                // Guard: If the customer already has an active entitlement for this product or
                // any product in the same subscription group, don't repurchase.
                let desiredGroup = product.subscription?.subscriptionGroupID
                for await result in Transaction.currentEntitlements {
                    if case .verified(let tx) = result {
                        if tx.productID == id {
                            return PurchaseResult(
                                id: UUID().uuidString,
                                productId: id,
                                state: .failed,
                                transactionDate: Date().timeIntervalSince1970 * 1000,
                                transactionId: nil,
                                originalTransactionId: nil,
                                errorCode: "ALREADY_OWNED",
                                errorMessage: "Product is already owned"
                            )
                        }
                        if let desiredGroup {
                            if let owned = try? await Product.products(for: [tx.productID]).first,
                               let ownedGroup = owned.subscription?.subscriptionGroupID,
                               ownedGroup == desiredGroup {
                                return PurchaseResult(
                                    id: UUID().uuidString,
                                    productId: id,
                                    state: .failed,
                                    transactionDate: Date().timeIntervalSince1970 * 1000,
                                    transactionId: nil,
                                    originalTransactionId: nil,
                                    errorCode: "ALREADY_OWNED",
                                    errorMessage: "An active subscription in the same group exists"
                                )
                            }
                        }
                    }
                }

                let result = try await product.purchase()
                switch result {
                case .success(let verification):
                    let transaction = try self.verified(verification)
                    defer { Task { await transaction.finish() } }
                    return PurchaseResult(
                        id: transaction.id.description,
                        productId: transaction.productID,
                        state: .purchased,
                        transactionDate: transaction.purchaseDate.timeIntervalSince1970 * 1000,
                        transactionId: transaction.id.description,
                        originalTransactionId: String(transaction.originalID),
                        errorCode: nil,
                        errorMessage: nil
                    )
                case .userCancelled:
                    return PurchaseResult(
                        id: UUID().uuidString,
                        productId: id,
                        state: .cancelled,
                        transactionDate: Date().timeIntervalSince1970 * 1000,
                        transactionId: nil,
                        originalTransactionId: nil,
                        errorCode: nil,
                        errorMessage: nil
                    )
                case .pending:
                    return PurchaseResult(
                        id: UUID().uuidString,
                        productId: id,
                        state: .pending,
                        transactionDate: Date().timeIntervalSince1970 * 1000,
                        transactionId: nil,
                        originalTransactionId: nil,
                        errorCode: nil,
                        errorMessage: nil
                    )
                @unknown default:
                    return PurchaseResult(
                        id: UUID().uuidString,
                        productId: id,
                        state: .failed,
                        transactionDate: Date().timeIntervalSince1970 * 1000,
                        transactionId: nil,
                        originalTransactionId: nil,
                        errorCode: "UNKNOWN",
                        errorMessage: "Unknown purchase result"
                    )
                }
            } catch {
                return PurchaseResult(
                    id: UUID().uuidString,
                    productId: id,
                    state: .failed,
                    transactionDate: Date().timeIntervalSince1970 * 1000,
                    transactionId: nil,
                    originalTransactionId: nil,
                    errorCode: "PURCHASE_ERROR",
                    errorMessage: error.localizedDescription
                )
            }
        }
    }

    func restore() throws -> Promise<[PurchaseResult]> {
        return Promise.async {
            var results: [PurchaseResult] = []
            do {
                for await result in Transaction.currentEntitlements {
                    if case .verified(let tx) = result {
                        results.append(
                            PurchaseResult(
                                id: tx.id.description,
                                productId: tx.productID,
                                state: .purchased,
                                transactionDate: tx.purchaseDate.timeIntervalSince1970 * 1000,
                                transactionId: tx.id.description,
                                originalTransactionId: String(tx.originalID),
                                errorCode: nil,
                                errorMessage: nil
                            )
                        )
                    }
                }
            }
            return results
        }
    }

    func observeTransactions(callback: @escaping (_ result: PurchaseResult) -> Void) throws {
        txStreamTask?.cancel()
        txStreamTask = Task.detached {
            for await result in Transaction.updates {
                switch result {
                case .verified(let tx):
                    let mapped = PurchaseResult(
                        id: tx.id.description,
                        productId: tx.productID,
                        state: .purchased,
                        transactionDate: tx.purchaseDate.timeIntervalSince1970 * 1000,
                        transactionId: tx.id.description,
                        originalTransactionId: String(tx.originalID),
                        errorCode: nil,
                        errorMessage: nil
                    )
                    await MainActor.run { callback(mapped) }
                    await tx.finish()
                case .unverified(_, let error):
                    let mapped = PurchaseResult(
                        id: UUID().uuidString,
                        productId: "",
                        state: .failed,
                        transactionDate: Date().timeIntervalSince1970 * 1000,
                        transactionId: nil,
                        originalTransactionId: nil,
                        errorCode: "UNVERIFIED",
                        errorMessage: error.localizedDescription
                    )
                    await MainActor.run { callback(mapped) }
                }
            }
        }
    }

    func finishTransaction(id: String) throws -> Promise<Void> {
        return Promise.async {
            for await result in Transaction.unfinished {
                if case .verified(let tx) = result, tx.id.description == id {
                    await tx.finish()
                    break
                }
            }
            return ()
        }
    }

    func syncCurrentEntitlements(callback: @escaping (_ result: PurchaseResult) -> Void) throws -> Promise<Void> {
        return Promise.async {
            for await result in Transaction.currentEntitlements {
                switch result {
                case .verified(let tx):
                    let mapped = PurchaseResult(
                        id: tx.id.description,
                        productId: tx.productID,
                        state: .purchased,
                        transactionDate: tx.purchaseDate.timeIntervalSince1970 * 1000,
                        transactionId: tx.id.description,
                        originalTransactionId: String(tx.originalID),
                        errorCode: nil,
                        errorMessage: nil
                    )
                    await MainActor.run { callback(mapped) }
                case .unverified(_, let error):
                    let mapped = PurchaseResult(
                        id: UUID().uuidString,
                        productId: "",
                        state: .failed,
                        transactionDate: Date().timeIntervalSince1970 * 1000,
                        transactionId: nil,
                        originalTransactionId: nil,
                        errorCode: "UNVERIFIED",
                        errorMessage: error.localizedDescription
                    )
                    await MainActor.run { callback(mapped) }
                }
            }
            return ()
        }
    }

    func checkUnfinishedTransactions(callback: @escaping (_ result: PurchaseResult) -> Void) throws -> Promise<Void> {
        return Promise.async {
            for await result in Transaction.unfinished {
                switch result {
                case .verified(let tx):
                    let mapped = PurchaseResult(
                        id: tx.id.description,
                        productId: tx.productID,
                        state: .purchased,
                        transactionDate: tx.purchaseDate.timeIntervalSince1970 * 1000,
                        transactionId: tx.id.description,
                        originalTransactionId: String(tx.originalID),
                        errorCode: nil,
                        errorMessage: nil
                    )
                    await MainActor.run { callback(mapped) }
                case .unverified(_, let error):
                    let mapped = PurchaseResult(
                        id: UUID().uuidString,
                        productId: "",
                        state: .failed,
                        transactionDate: Date().timeIntervalSince1970 * 1000,
                        transactionId: nil,
                        originalTransactionId: nil,
                        errorCode: "UNVERIFIED",
                        errorMessage: error.localizedDescription
                    )
                    await MainActor.run { callback(mapped) }
                }
            }
            return ()
        }
    }

    func sync() throws -> Promise<Void> {
        return Promise.async {
            if #available(iOS 15.0, *) {
                try await AppStore.sync()
            }
            return ()
        }
    }

    private func verified<T>(_ result: VerificationResult<T>) throws -> T {
        switch result {
        case .unverified(_, let error):
            throw NSError(domain: "StoreKit", code: -1, userInfo: [NSLocalizedDescriptionKey: error.localizedDescription])
        case .verified(let safe):
            return safe

        }
    }

    private func mapType(_ t: Product.ProductType) -> SKProductType {
        switch t {
        case .consumable: return .consumable
        case .nonConsumable: return .nonconsumable
        case .autoRenewable: return .autorenewable
        case .nonRenewable: return .nonrenewing
        default: return .nonconsumable
        }
    }

    deinit {
        txStreamTask?.cancel()
    }
}
