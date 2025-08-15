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
                        errorCode: "PRODUCT_NOT_FOUND",
                        errorMessage: "Product \(id) not found"
                    )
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

    func observeTransactions() throws {
        txStreamTask?.cancel()
        txStreamTask = Task.detached {
            for await result in Transaction.updates {
                if case .verified(let tx) = result {
                    await tx.finish()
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
