import type {
  PurchaseResult,
  SKProduct,
} from '@omendilly/react-native-nitro-iap'
import { StoreKitModule } from '@omendilly/react-native-nitro-iap'
import React, { useCallback, useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native'
import {
  GestureHandlerRootView,
  RefreshControl,
} from 'react-native-gesture-handler'

const App = () => {
  const productIds: string[] = []

  const [loadingProducts, setLoadingProducts] = useState(false)
  const [products, setProducts] = useState<SKProduct[]>([])

  const [purchasingId, setPurchasingId] = useState<string | null>(null)
  const [lastPurchase, setLastPurchase] = useState<PurchaseResult | null>(null)
  const [restoring, setRestoring] = useState(false)
  const [restored, setRestored] = useState<PurchaseResult[]>([])
  const [owned, setOwned] = useState<Record<string, boolean>>({})

  const appendRestored = useCallback((event: PurchaseResult) => {
    setRestored((prev) => {
      const exists = prev.some((p) => p.id === event.id)
      if (exists) return prev
      return [event, ...prev].slice(0, 50)
    })
    if (event.state === 'purchased' && event.productId) {
      setOwned((prev) => ({ ...prev, [event.productId]: true }))
    }
  }, [])

  const handleBeginRefund = useCallback(
    async (explicitProductId?: string) => {
      if (Platform.OS !== 'ios') {
        Alert.alert('iOS only', 'StoreKit is only available on iOS')
        return
      }
      const productId = explicitProductId ?? lastPurchase?.productId
      if (!productId) {
        Alert.alert(
          'Refund',
          'No product to refund. Buy something first, or choose a product.'
        )
        return
      }
      try {
        const status = await StoreKitModule.beginRefundRequest(productId)
        if (status === 'success') {
          Alert.alert('Refund', 'Refund flow started')
        } else if (status === 'userCancelled') {
          Alert.alert('Refund', 'User cancelled')
        } else {
          Alert.alert('Refund', 'Failed to start refund request')
        }
      } catch (e: any) {
        Alert.alert('Error', String(e?.message ?? e))
      }
    },
    [lastPurchase]
  )

  const handleManageSubscriptions = useCallback(async () => {
    if (Platform.OS !== 'ios') {
      Alert.alert('iOS only', 'StoreKit is only available on iOS')
      return
    }
    try {
      await StoreKitModule.showManageSubscriptions()
    } catch (e: any) {
      Alert.alert('Error', String(e?.message ?? e))
    }
  }, [])

  const handleRedeemCode = useCallback(async () => {
    if (Platform.OS !== 'ios') {
      Alert.alert('iOS only', 'StoreKit is only available on iOS')
      return
    }
    try {
      await StoreKitModule.presentCodeRedemptionSheet()
    } catch (e: any) {
      Alert.alert('Error', String(e?.message ?? e))
    }
  }, [])

  const handleLoadProducts = useCallback(async () => {
    if (Platform.OS !== 'ios') {
      Alert.alert('iOS only', 'StoreKit is only available on iOS')
      return
    }
    try {
      setLoadingProducts(true)
      const result = await StoreKitModule.getProducts(
        productIds.map((id) => ({ value: id.trim() }))
      )
      setProducts(result)
    } catch (e: any) {
      Alert.alert('Error', String(e?.message ?? e))
    } finally {
      setLoadingProducts(false)
    }
  }, [productIds])

  const handlePurchase = useCallback(async (id: string) => {
    if (Platform.OS !== 'ios') {
      Alert.alert('iOS only', 'StoreKit is only available on iOS')
      return
    }
    try {
      setPurchasingId(id)
      const result = await StoreKitModule.purchase(id)
      setLastPurchase(result)
      if (result.state === 'purchased') {
        Alert.alert('Purchased', `Purchased ${result.productId}`)
      } else if (result.state === 'pending') {
        Alert.alert('Pending', 'Purchase is pending')
      } else if (result.state === 'cancelled') {
        Alert.alert('Cancelled', 'User cancelled the purchase')
      } else if (result.state === 'deferred') {
        Alert.alert('Deferred', 'Purchase is deferred')
      } else if (result.state === 'failed') {
        Alert.alert('Failed', result.errorMessage ?? 'Unknown error')
      }
    } catch (e: any) {
      Alert.alert('Error', String(e?.message ?? e))
    } finally {
      setPurchasingId(null)
    }
  }, [])

  const handleFinishLastTransaction = useCallback(async () => {
    if (!lastPurchase) return
    try {
      await StoreKitModule.finishTransaction(lastPurchase.id)
      Alert.alert('Finished', `Finished transaction ${lastPurchase.id}`)
    } catch (e: any) {
      Alert.alert('Error', String(e?.message ?? e))
    }
  }, [lastPurchase])

  const handleRestore = useCallback(async () => {
    if (Platform.OS !== 'ios') {
      Alert.alert('iOS only', 'StoreKit is only available on iOS')
      return
    }
    try {
      setRestoring(true)
      const result = await StoreKitModule.restore()
      setRestored((prev) => {
        const merged = [...result, ...prev]
        const seen = new Set<string>()
        const uniq: PurchaseResult[] = []
        for (const r of merged) {
          const key = r.id
          if (!seen.has(key)) {
            seen.add(key)
            uniq.push(r)
          }
        }
        // Update owned map for all purchased items
        setOwned((prevOwned) => {
          const next = { ...prevOwned }
          for (const r of uniq) {
            if (r.state === 'purchased' && r.productId) next[r.productId] = true
          }
          return next
        })
        return uniq
      })
      Alert.alert('Restore', `Restored ${result.length} purchases`)
    } catch (e: any) {
      Alert.alert('Error', String(e?.message ?? e))
    } finally {
      setRestoring(false)
    }
  }, [])

  useEffect(() => {
    handleLoadProducts()
    // Initialize entitlements and unfinished checks once on mount
    if (Platform.OS === 'ios') {
      // Fire and forget; callbacks append to restored log
      StoreKitModule.syncCurrentEntitlements((event) => {
        appendRestored(event)
      }).catch(() => {})
      StoreKitModule.checkUnfinishedTransactions((event) => {
        appendRestored(event)
      }).catch(() => {})
    }
  }, [])

  React.useEffect(() => {
    if (Platform.OS !== 'ios') return
    try {
      StoreKitModule.observeTransactions((event) => {
        // Update last purchase and append to restored list as a running log
        setLastPurchase(event)
        appendRestored(event)
      })
    } catch {}
  }, [])

  const handleSyncEntitlements = useCallback(async () => {
    if (Platform.OS !== 'ios') return
    try {
      await StoreKitModule.syncCurrentEntitlements((event) => {
        appendRestored(event)
      })
      Alert.alert('Entitlements', 'Synced current entitlements')
    } catch (e: any) {
      Alert.alert('Error', String(e?.message ?? e))
    }
  }, [])

  const handleCheckUnfinished = useCallback(async () => {
    if (Platform.OS !== 'ios') return
    try {
      await StoreKitModule.checkUnfinishedTransactions((event) => {
        appendRestored(event)
      })
      Alert.alert('Transactions', 'Checked unfinished transactions')
    } catch (e: any) {
      Alert.alert('Error', String(e?.message ?? e))
    }
  }, [])

  return (
    <GestureHandlerRootView style={styles.gestureHandlerRott}>
      <SafeAreaView style={styles.container}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={loadingProducts}
              onRefresh={handleLoadProducts}
            />
          }
        >
          <Text style={styles.title}>StoreKit Test UI</Text>

          {Platform.OS !== 'ios' ? (
            <View style={styles.section}>
              <Text style={styles.description}>
                This demo is available on iOS only.
              </Text>
            </View>
          ) : null}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Products</Text>
            {products.length === 0 ? (
              <Text style={styles.muted}>No products loaded</Text>
            ) : (
              products.map((p) => (
                <View key={p.id} style={styles.productRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.productTitle}>{p.title}</Text>
                    <Text style={styles.productSubtitle}>
                      {p.price} {p.currencyCode} • {p.type}
                    </Text>
                    <Text style={styles.productId}>{p.id}</Text>
                  </View>
                  <View
                    style={{
                      justifyContent: 'center',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <TouchableOpacity
                      disabled={purchasingId === p.id || !!owned[p.id]}
                      onPress={() => handlePurchase(p.id)}
                      style={styles.smallButton}
                    >
                      {owned[p.id] ? (
                        <Text style={styles.smallButtonText}>Owned</Text>
                      ) : purchasingId === p.id ? (
                        <ActivityIndicator color="#fff" />
                      ) : (
                        <Text style={styles.smallButtonText}>Buy</Text>
                      )}
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => handleBeginRefund(p.id)}>
                      <Text style={styles.smallButtonSecondaryText}>
                        Refund
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            )}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Last Purchase</Text>
            {lastPurchase ? (
              <View>
                <Text style={styles.code}>
                  {JSON.stringify(lastPurchase, null, 2)}
                </Text>
                <View>
                  <TouchableOpacity
                    onPress={handleFinishLastTransaction}
                    style={styles.button}
                  >
                    <Text style={styles.buttonText}>Finish Transaction</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleBeginRefund()}
                    style={[
                      styles.button,
                      { backgroundColor: '#ff9f0a', marginTop: 8 },
                    ]}
                  >
                    <Text style={styles.buttonText}>
                      Begin Refund (Last Purchase)
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <Text style={styles.muted}>No purchases yet</Text>
            )}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Restore Purchases</Text>
            <TouchableOpacity
              disabled={restoring}
              onPress={handleRestore}
              style={[styles.button, restoring && styles.buttonDisabled]}
            >
              {restoring ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.buttonText}>Restore</Text>
              )}
            </TouchableOpacity>
            {restored.length > 0 ? (
              <View style={{ marginTop: 12 }}>
                {restored.map((r) => (
                  <Text key={r.id} style={styles.code}>
                    {JSON.stringify(r)}
                  </Text>
                ))}
              </View>
            ) : null}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Manage Subscriptions</Text>
            <TouchableOpacity
              onPress={handleManageSubscriptions}
              style={[styles.button, { backgroundColor: '#5856D6' }]}
            >
              <Text style={styles.buttonText}>Open Subscriptions</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Redeem Code</Text>
            <Text style={styles.description}>
              Opens the system code redemption sheet (iOS 14+).
            </Text>
            <TouchableOpacity
              onPress={handleRedeemCode}
              style={[styles.button, { backgroundColor: '#FF3B30' }]}
            >
              <Text style={styles.buttonText}>Redeem Code</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Transaction Utilities</Text>
            <TouchableOpacity
              onPress={handleSyncEntitlements}
              style={[styles.button, { backgroundColor: '#34C759' }]}
            >
              <Text style={styles.buttonText}>Sync Current Entitlements</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleCheckUnfinished}
              style={[styles.button, { backgroundColor: '#AF52DE' }]}
            >
              <Text style={styles.buttonText}>
                Check Unfinished Transactions
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </SafeAreaView>
    </GestureHandlerRootView>
  )
}

const styles = StyleSheet.create({
  gestureHandlerRott: {
    flex: 1,
  },
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 40,
    gap: 16,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    textAlign: 'center',
    color: '#333',
    marginBottom: 4,
  },
  section: {
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 3.84,
    elevation: 3,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 8,
    color: '#333',
  },
  description: {
    fontSize: 14,
    color: '#666',
    marginBottom: 12,
  },
  input: {
    backgroundColor: '#f2f2f2',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#333',
  },
  button: {
    marginTop: 12,
    backgroundColor: '#007AFF',
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: '#fff',
    fontWeight: '600',
  },
  muted: {
    color: '#888',
  },
  productRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  productTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#222',
  },
  productSubtitle: {
    fontSize: 13,
    color: '#666',
    marginTop: 2,
  },
  productId: {
    fontSize: 12,
    color: '#999',
    marginTop: 2,
  },
  smallButton: {
    backgroundColor: '#34C759',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallButtonText: {
    color: '#fff',
    fontWeight: '600',
  },
  smallButtonSecondary: {
    backgroundColor: '#FFD60A',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
  },
  smallButtonSecondaryText: {
    color: '#333',
    fontWeight: '400',
    fontSize: 12,
  },
  code: {
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace' }),
    backgroundColor: '#f6f6f6',
    color: '#333',
    fontSize: 12,
    padding: 8,
    borderRadius: 8,
  },
})

export default App
