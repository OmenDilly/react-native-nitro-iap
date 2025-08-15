import { NitroModules } from 'react-native-nitro-modules'
import type {
  PurchaseResult,
  PurchaseState,
  SKProduct,
  SKProductType,
  StoreKit,
} from './specs/StoreKit.nitro'

export type {
  PurchaseResult,
  PurchaseState,
  SKProduct,
  SKProductType,
  StoreKit,
}

export const StoreKitModule =
  NitroModules.createHybridObject<StoreKit>('StoreKit')
