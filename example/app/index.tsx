import type {
  PurchaseResult,
  SKProduct,
} from '@omendilly/react-native-nitro-iap'
import { StoreKitModule } from '@omendilly/react-native-nitro-iap'
import React, { useCallback, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'

const App = () => {
  const [rawProductIds, setRawProductIds] = useState(
    'trenera.pro.subscription, trenera.pro.subscription.yearly'
  )
  const productIds = useMemo(
    () =>
      rawProductIds
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    [rawProductIds]
  )

  const [loadingProducts, setLoadingProducts] = useState(false)
  const [products, setProducts] = useState<SKProduct[]>([])

  const [purchasingId, setPurchasingId] = useState<string | null>(null)
  const [lastPurchase, setLastPurchase] = useState<PurchaseResult | null>(null)
  const [restoring, setRestoring] = useState(false)
  const [restored, setRestored] = useState<PurchaseResult[]>([])

  const handleLoadProducts = useCallback(async () => {
    if (Platform.OS !== 'ios') {
      Alert.alert('iOS only', 'StoreKit is only available on iOS')
      return
    }
    try {
      setLoadingProducts(true)
      const result = await StoreKitModule.getProducts(
        productIds.map((id) => ({ value: id }))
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
      setRestored(result)
      Alert.alert('Restore', `Restored ${result.length} purchases`)
    } catch (e: any) {
      Alert.alert('Error', String(e?.message ?? e))
    } finally {
      setRestoring(false)
    }
  }, [])

  return (
    <GestureHandlerRootView style={styles.gestureHandlerRott}>
      <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <Text style={styles.title}>StoreKit Test UI</Text>

          {Platform.OS !== 'ios' ? (
            <View style={styles.section}>
              <Text style={styles.description}>
                This demo is available on iOS only.
              </Text>
            </View>
          ) : null}

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>1) Product IDs</Text>
            <Text style={styles.description}>
              Enter comma-separated product identifiers configured in App Store
              Connect.
            </Text>
            <TextInput
              value={rawProductIds}
              onChangeText={setRawProductIds}
              placeholder="com.example.consumable, com.example.sub"
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.input}
            />
            <TouchableOpacity
              disabled={loadingProducts}
              onPress={handleLoadProducts}
              style={[styles.button, loadingProducts && styles.buttonDisabled]}
            >
              {loadingProducts ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.buttonText}>Load Products</Text>
              )}
            </TouchableOpacity>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>2) Products</Text>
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
                  <TouchableOpacity
                    disabled={purchasingId === p.id}
                    onPress={() => handlePurchase(p.id)}
                    style={styles.smallButton}
                  >
                    {purchasingId === p.id ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <Text style={styles.smallButtonText}>Buy</Text>
                    )}
                  </TouchableOpacity>
                </View>
              ))
            )}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>3) Last Purchase</Text>
            {lastPurchase ? (
              <View>
                <Text style={styles.code}>
                  {JSON.stringify(lastPurchase, null, 2)}
                </Text>
                <TouchableOpacity
                  onPress={handleFinishLastTransaction}
                  style={styles.button}
                >
                  <Text style={styles.buttonText}>Finish Transaction</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <Text style={styles.muted}>No purchases yet</Text>
            )}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>4) Restore Purchases</Text>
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
  },
  smallButtonText: {
    color: '#fff',
    fontWeight: '600',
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
