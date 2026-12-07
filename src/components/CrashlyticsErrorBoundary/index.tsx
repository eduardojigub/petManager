import React, { useContext } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { getCrashlytics, recordError } from '@react-native-firebase/crashlytics';
import { LanguageContext } from '../../context/LanguageContext';

type Props = { children: React.ReactNode };
type State = { failed: boolean };

function CrashFallback() {
  const { t } = useContext(LanguageContext);
  return (
    <View style={styles.fill}>
      <Text style={styles.title}>{t('crash.title')}</Text>
      <Text style={styles.body}>{t('crash.body')}</Text>
    </View>
  );
}

/**
 * Render errors are caught here and sent as non-fatal reports.
 * The component stack and props are not attached.
 */
export default class CrashlyticsErrorBoundary extends React.Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error): void {
    try {
      recordError(getCrashlytics(), error, 'ReactRenderError');
    } catch {
      // A failure to report must not hide the fallback.
    }
  }

  render() {
    if (this.state.failed) return <CrashFallback />;
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  title: {
    fontFamily: 'Poppins_700Bold',
    fontSize: 20,
    color: '#41245C',
    textAlign: 'center',
    marginBottom: 8,
  },
  body: {
    fontFamily: 'Poppins_400Regular',
    fontSize: 15,
    color: '#666',
    textAlign: 'center',
  },
});
