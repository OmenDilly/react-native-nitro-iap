import type { HybridObject } from 'react-native-nitro-modules'

// this is a temporary workaround for Swift Compiler issue https://github.com/mrousavy/nitro/issues/459
export interface StringHolder {
  value: string
}

export interface StoreKit extends HybridObject<{ ios: 'swift' }> {
  getProducts(ids: StringHolder[]): Promise<SKProduct[]>
  purchase(id: string): Promise<PurchaseResult>
  restore(): Promise<PurchaseResult[]>
  observeTransactions(callback: (result: PurchaseResult) => void): void
  finishTransaction(id: string): Promise<void>
  beginRefundRequest(id: string): Promise<RefundRequestStatus>
  showManageSubscriptions(): Promise<void>
  presentCodeRedemptionSheet(): Promise<void>
  sync(): Promise<void>
  syncCurrentEntitlements(
    callback: (result: PurchaseResult) => void
  ): Promise<void>
  checkUnfinishedTransactions(
    callback: (result: PurchaseResult) => void
  ): Promise<void>
}

export type SKProductType =
  | 'consumable'
  | 'nonConsumable'
  | 'autoRenewable'
  | 'nonRenewing'

export interface SKProduct {
  id: string
  type: SKProductType
  title: string
  description: string
  price: string
  currencyCode: string
}

export type PurchaseState =
  | 'purchased'
  | 'pending'
  | 'failed'
  | 'deferred'
  | 'cancelled'

export interface PurchaseResult {
  id: string
  productId: string
  state: PurchaseState
  transactionDate: number
  transactionId?: string
  originalTransactionId?: string
  errorCode?: string
  errorMessage?: string
}

export type RefundRequestStatus = 'success' | 'userCancelled' | 'error'
