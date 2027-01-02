import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { Logo } from '@/components/logo';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { useThemeColors } from '@/hooks/use-theme';
import { apiRequest, ApiError } from '@/lib/api-client';
import { setToken } from '@/lib/auth';
import { fieldErrors, loginSchema } from '@picx/validation';
import type { AuthTokenResponse } from '@picx/api-types';

export default function LoginScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleLogin() {
    setFormError(null);
    const parsed = loginSchema.safeParse({ username, password });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});

    setSubmitting(true);
    try {
      const data = await apiRequest<AuthTokenResponse>('/auth/login/', {
        method: 'POST',
        body: parsed.data,
        token: null,
      });
      await setToken(data.token);
      router.replace('/(app)');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setFormError('Incorrect username or password.');
      } else if (error instanceof ApiError) {
        setFormError(error.message);
      } else {
        setFormError('Something went wrong. Try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen>
      <View style={styles.header}>
        <Logo size="lg" />
        <Text style={[styles.title, { color: colors.text }]}>Welcome back</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Log in to your picX account.
        </Text>
      </View>

      <View style={styles.form}>
        {formError ? (
          <View style={[styles.banner, { backgroundColor: colors.danger }]}>
            <Text style={[styles.bannerText, { color: colors.primaryText }]}>{formError}</Text>
          </View>
        ) : null}

        <TextField
          label="Username"
          value={username}
          onChangeText={setUsername}
          autoComplete="username"
          error={errors.username}
          placeholder="your_username"
        />
        <TextField
          label="Password"
          value={password}
          onChangeText={setPassword}
          autoComplete="password"
          secureTextEntry
          error={errors.password}
          placeholder="Your password"
        />
        <Button
          label={submitting ? 'Logging in…' : 'Log in'}
          onPress={handleLogin}
          loading={submitting}
          disabled={submitting}
        />
      </View>

      <View style={styles.footer}>
        <Text style={{ color: colors.textSecondary }}>No account yet? </Text>
        <Link href="/(auth)/register" style={{ color: colors.primary, fontWeight: '600' }}>
          Sign up
        </Link>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: 'center', gap: 8, marginTop: 32 },
  title: { fontSize: 26, fontWeight: '700', marginTop: 16 },
  subtitle: { fontSize: 15 },
  form: { gap: 16, marginTop: 24 },
  banner: { borderRadius: 10, padding: 12 },
  bannerText: { fontSize: 14 },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 24,
    fontSize: 15,
  },
});
