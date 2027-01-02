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
import { fieldErrors, registerSchema } from '@picx/validation';
import type { AuthTokenResponse } from '@picx/api-types';

export default function RegisterScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleRegister() {
    setFormError(null);
    const parsed = registerSchema.safeParse({ username, email, password });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});

    setSubmitting(true);
    try {
      const data = await apiRequest<AuthTokenResponse>('/auth/register/', {
        method: 'POST',
        body: parsed.data,
        token: null,
      });
      await setToken(data.token);
      router.replace('/(app)');
    } catch (error) {
      if (error instanceof ApiError) {
        const details = error.details;
        if (details && typeof details === 'object' && !Array.isArray(details)) {
          const mapped: Record<string, string> = {};
          for (const [key, value] of Object.entries(details as Record<string, unknown>)) {
            const first = Array.isArray(value) ? value[0] : value;
            if (typeof first === 'string') mapped[key] = first;
          }
          if (Object.keys(mapped).length > 0) {
            setErrors(mapped);
            return;
          }
        }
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
        <Text style={[styles.title, { color: colors.text }]}>Create your account</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          One account for web, Android and iOS.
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
          label="Email"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoComplete="email"
          error={errors.email}
          hint="Used for account recovery. Never shared."
          placeholder="you@example.com"
        />
        <TextField
          label="Password"
          value={password}
          onChangeText={setPassword}
          autoComplete="new-password"
          secureTextEntry
          error={errors.password}
          hint="At least 10 characters."
          placeholder="Choose a strong password"
        />
        <Button
          label={submitting ? 'Creating account…' : 'Sign up'}
          onPress={handleRegister}
          loading={submitting}
          disabled={submitting}
        />
      </View>

      <View style={styles.footer}>
        <Text style={{ color: colors.textSecondary }}>Already have an account? </Text>
        <Link href="/(auth)/login" style={{ color: colors.primary, fontWeight: '600' }}>
          Log in
        </Link>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: 'center', gap: 8, marginTop: 32 },
  title: { fontSize: 26, fontWeight: '700', marginTop: 16 },
  subtitle: { fontSize: 15, textAlign: 'center' },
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
