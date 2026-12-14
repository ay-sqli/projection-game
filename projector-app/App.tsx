// App Android du projecteur : trouve le PC qui fait tourner le serveur de projection,
// puis affiche l'écran du projecteur en plein écran, sans barre ni onglet.
// Tout se pilote à la télécommande du projecteur : flèches, OK et Retour.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useKeepAwake } from 'expo-keep-awake';
import { NavigationBar } from 'expo-navigation-bar';
import * as Network from 'expo-network';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { WebView, type WebViewProps } from 'react-native-webview';

import { DEFAULT_PORT, normalizeHost, portOf, probe, scanSubnet } from './src/discovery';

// Les types livrés avec react-native-webview 14 réduisent ses props à « never » sous TypeScript 6
// (WebViewProps & undefined). On redonne au composant un type utilisable.
type WebViewHandle = { requestFocus: () => void };
const PageView = WebView as unknown as React.ComponentType<WebViewProps & React.RefAttributes<WebViewHandle>>;

const STORAGE_KEY = 'serverHost';
const MAX_RETRIES = 5; // au-delà, on recherche le PC sur le réseau (son adresse a pu changer)
const RETRY_DELAY_MS = 3000;

type Screen =
  | { kind: 'searching'; step: string; done: number; total: number }
  | { kind: 'notfound'; message: string }
  | { kind: 'manual'; error: string }
  | { kind: 'connected'; host: string };

export default function App() {
  useKeepAwake();

  const [screen, setScreen] = useState<Screen>({ kind: 'searching', step: 'Démarrage…', done: 0, total: 0 });
  const [menuOpen, setMenuOpen] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [address, setAddress] = useState('');
  const searchId = useRef(0);
  const retries = useRef(0);
  const webview = useRef<WebViewHandle>(null);

  const focusPage = useCallback(() => {
    setTimeout(() => webview.current?.requestFocus(), 50);
  }, []);

  const connect = useCallback((host: string) => {
    retries.current = 0;
    setLoadError(false);
    setMenuOpen(false);
    setScreen({ kind: 'connected', host });
  }, []);

  const search = useCallback(async () => {
    const id = ++searchId.current;
    const cancelled = () => id !== searchId.current;
    setMenuOpen(false);
    setScreen({ kind: 'searching', step: 'Connexion au dernier PC utilisé…', done: 0, total: 0 });

    const saved = await AsyncStorage.getItem(STORAGE_KEY).catch(() => null);
    if (cancelled()) return;
    if (saved && (await probe(saved))) {
      if (!cancelled()) connect(saved);
      return;
    }

    const ip = await Network.getIpAddressAsync().catch(() => '');
    if (cancelled()) return;
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip) || ip === '0.0.0.0') {
      setScreen({ kind: 'notfound', message: 'Le projecteur ne semble pas connecté au Wi-Fi.' });
      return;
    }

    const network = ip.split('.').slice(0, 3).join('.') + '.x';
    const step = 'Recherche du PC sur le réseau ' + network + '…';
    setScreen({ kind: 'searching', step, done: 0, total: 254 });
    const found = await scanSubnet(
      ip,
      saved ? portOf(saved) : DEFAULT_PORT,
      (done, total) => {
        if (!cancelled()) setScreen({ kind: 'searching', step, done, total });
      },
      cancelled
    );
    if (cancelled()) return;
    if (found) {
      connect(found);
    } else {
      setScreen({
        kind: 'notfound',
        message:
          'Aucun serveur trouvé sur le réseau ' + network + '. Vérifie que « npm start » tourne sur le PC ' +
          'et que le PC et le projecteur sont sur le même Wi-Fi.',
      });
    }
  }, [connect]);

  const openManual = useCallback((prefill: string) => {
    searchId.current++; // arrête une recherche en cours
    setMenuOpen(false);
    setAddress(prefill);
    setScreen({ kind: 'manual', error: '' });
  }, []);

  const submitManual = useCallback(async () => {
    const host = normalizeHost(address);
    if (!host) {
      setScreen({ kind: 'manual', error: 'Adresse invalide. Exemple : 192.168.1.125 ou 192.168.1.125:3000' });
      return;
    }
    const id = ++searchId.current;
    setScreen({ kind: 'searching', step: 'Connexion à ' + host + '…', done: 0, total: 0 });
    const ok = await probe(host);
    if (id !== searchId.current) return;
    if (ok) connect(host);
    else setScreen({ kind: 'manual', error: 'Pas de serveur de projection à l\'adresse ' + host + '.' });
  }, [address, connect]);

  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    focusPage();
  }, [focusPage]);

  // Démarrage : recherche du PC.
  useEffect(() => {
    search();
  }, [search]);

  // Barres système masquées, y compris au retour dans l'app.
  useEffect(() => {
    NavigationBar.setHidden(true);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') NavigationBar.setHidden(true);
    });
    return () => sub.remove();
  }, []);

  // Si la page ne charge pas (PC éteint, serveur arrêté), nouvelle tentative automatique.
  useEffect(() => {
    if (!loadError || screen.kind !== 'connected') return;
    const timer = setTimeout(() => {
      retries.current += 1;
      if (retries.current > MAX_RETRIES) {
        search();
        return;
      }
      setLoadError(false);
      setReloadKey((k) => k + 1);
    }, RETRY_DELAY_MS);
    return () => clearTimeout(timer);
  }, [loadError, screen, search]);

  // Bouton Retour de la télécommande : ouvre le menu plutôt que de quitter l'app.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (menuOpen) {
        closeMenu();
        return true;
      }
      if (screen.kind === 'connected') {
        setMenuOpen(true);
        return true;
      }
      if (screen.kind === 'manual') {
        search();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [menuOpen, screen, search, closeMenu]);

  let content: React.ReactNode;

  if (screen.kind === 'connected') {
    const host = screen.host;
    content = (
      <View style={styles.fill}>
        <PageView
          key={reloadKey}
          ref={webview}
          source={{ uri: 'http://' + host + '/' }}
          style={styles.web}
          containerStyle={styles.fill}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          cacheEnabled={false}
          mediaPlaybackRequiresUserAction={false}
          allowsFullscreenVideo
          setBuiltInZoomControls={false}
          setDisplayZoomControls={false}
          overScrollMode="never"
          textZoom={100}
          androidLayerType="hardware"
          webviewDebuggingEnabled
          // Sa présence signale à la page qu'elle tourne dans l'app (window.ReactNativeWebView).
          onMessage={() => {}}
          onLoad={() => {
            retries.current = 0;
            setLoadError(false);
            AsyncStorage.setItem(STORAGE_KEY, host).catch(() => {});
            focusPage();
          }}
          onError={() => setLoadError(true)}
          onHttpError={() => setLoadError(true)}
          onRenderProcessGone={() => setLoadError(true)}
          renderError={() => <View style={styles.black} />}
        />

        {loadError && (
          <View style={styles.overlay}>
            <Text style={styles.title}>Connexion au PC perdue</Text>
            <Text style={styles.body}>
              Nouvelle tentative dans quelques secondes ({Math.min(retries.current + 1, MAX_RETRIES)} sur {MAX_RETRIES}).
            </Text>
            <View style={styles.buttons}>
              <Button label="Chercher le PC" onPress={search} primary preferred />
              <Button label="Entrer l'adresse" onPress={() => openManual(host)} />
            </View>
          </View>
        )}

        {menuOpen && !loadError && (
          <View style={styles.overlay}>
            <Text style={styles.title}>Menu</Text>
            <Text style={styles.body}>Connecté à {host}</Text>
            <View style={styles.menu}>
              <Button label="Reprendre" onPress={closeMenu} primary preferred />
              <Button
                label="Recharger la page"
                onPress={() => {
                  setReloadKey((k) => k + 1);
                  closeMenu();
                }}
              />
              <Button label="Chercher le PC à nouveau" onPress={search} />
              <Button label="Entrer l'adresse du PC" onPress={() => openManual(host)} />
              <Button label="Quitter l'application" onPress={() => BackHandler.exitApp()} />
            </View>
          </View>
        )}
      </View>
    );
  } else if (screen.kind === 'searching') {
    content = (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={AMBER} />
        <Text style={styles.title}>{screen.step}</Text>
        <Text style={styles.body}>
          {screen.total ? Math.round((screen.done / screen.total) * 100) + ' %' : ' '}
        </Text>
        <View style={styles.buttons}>
          <Button label="Entrer l'adresse du PC" onPress={() => openManual('')} preferred />
        </View>
      </View>
    );
  } else if (screen.kind === 'notfound') {
    content = (
      <View style={styles.center}>
        <Text style={styles.title}>PC introuvable</Text>
        <Text style={styles.body}>{screen.message}</Text>
        <View style={styles.buttons}>
          <Button label="Chercher à nouveau" onPress={search} primary preferred />
          <Button label="Entrer l'adresse" onPress={() => openManual('')} />
        </View>
      </View>
    );
  } else {
    content = (
      <View style={styles.center}>
        <Text style={styles.title}>Adresse du PC</Text>
        <Text style={styles.body}>
          Elle s'affiche dans le terminal du PC au lancement de « npm start », par exemple 192.168.1.125:3000.
        </Text>
        <TextInput
          style={styles.input}
          value={address}
          onChangeText={(text) => {
            setAddress(text);
            if (screen.error) setScreen({ kind: 'manual', error: '' });
          }}
          onSubmitEditing={submitManual}
          placeholder="192.168.1.125:3000"
          placeholderTextColor="#5d5d66"
          keyboardType="url"
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
          returnKeyType="go"
        />
        <Text style={styles.error}>{screen.error || ' '}</Text>
        <View style={styles.buttons}>
          <Button label="Se connecter" onPress={submitManual} primary />
          <Button label="Chercher automatiquement" onPress={search} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <StatusBar hidden style="light" />
      <NavigationBar hidden style="light" />
      {content}
    </View>
  );
}

// Bouton utilisable au doigt comme à la télécommande : il prend le focus des flèches
// et réagit à la touche OK.
function Button(props: { label: string; onPress: () => void; primary?: boolean; preferred?: boolean }) {
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      focusable
      hasTVPreferredFocus={props.preferred}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPress={props.onPress}
      style={({ pressed }) => [
        styles.button,
        props.primary && styles.primary,
        (focused || pressed) && styles.focused,
      ]}
    >
      <Text style={[styles.buttonText, props.primary && styles.primaryText]}>{props.label}</Text>
    </Pressable>
  );
}

const AMBER = '#f0a020';

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  fill: { flex: 1, backgroundColor: '#000' },
  web: { flex: 1, backgroundColor: '#000' },
  black: { flex: 1, backgroundColor: '#000' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 48, gap: 18 },
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0,0,0,0.88)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 48,
    gap: 18,
  },
  title: { color: '#e6e6ec', fontSize: 30, fontWeight: '600', textAlign: 'center' },
  body: { color: '#9a9aa6', fontSize: 20, textAlign: 'center', maxWidth: 820, lineHeight: 28 },
  error: { color: '#e06055', fontSize: 18, textAlign: 'center' },
  buttons: { flexDirection: 'row', gap: 16, marginTop: 8, flexWrap: 'wrap', justifyContent: 'center' },
  menu: { gap: 12, marginTop: 8, minWidth: 380 },
  button: {
    minHeight: 56,
    paddingHorizontal: 28,
    borderRadius: 14,
    borderWidth: 3,
    borderColor: '#2c2c35',
    backgroundColor: '#18181d',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: { backgroundColor: AMBER, borderColor: AMBER },
  focused: { borderColor: '#ffffff' },
  buttonText: { color: '#d8d8e0', fontSize: 20 },
  primaryText: { color: '#1a1200', fontWeight: '700' },
  input: {
    width: 520,
    maxWidth: '100%',
    minHeight: 60,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#3a3a44',
    backgroundColor: '#101014',
    color: '#e6e6ec',
    fontSize: 24,
    paddingHorizontal: 18,
    textAlign: 'center',
  },
});
