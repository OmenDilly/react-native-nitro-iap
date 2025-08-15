import type { HybridObject } from 'react-native-nitro-modules'

// this is a temporary workaround for Swift Compiler issue https://github.com/mrousavy/nitro/issues/459
export interface StringHolder {
  value: string
}

export interface StoreKit extends HybridObject<{ ios: 'swift' }> {
  getProducts(ids: StringHolder[]): Promise<SKProduct[]>
  purchase(id: string): Promise<PurchaseResult>
  restore(): Promise<PurchaseResult[]>
  observeTransactions(): void
  finishTransaction(id: string): Promise<void>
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
  errorCode?: string
  errorMessage?: string
}
