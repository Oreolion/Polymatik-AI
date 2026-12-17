import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import { layout, radii, spacing, typography } from '@polymatik/ui-tokens';
import { useDiscoverySession } from '../../components/discovery-session';
import { Page } from '../../components/page';
import { RouteButton } from '../../components/route-button';
import { usePalette } from '../../components/use-palette';

export default function SignIn() {
  const { colors } = usePalette();
  const { auth } = useDiscoverySession();

  if (!auth.configured) {
    return (
      <Page
        section="ACCOUNT"
        heading="Sign-in is not available yet."
        description="You can explore the app without sharing any account details. We will ask for those only when secure sign-in is ready."
      >
        <RouteButton href="/" replace>
          Back to Discover
        </RouteButton>
      </Page>
    );
  }

  if (auth.status === 'signed-in' && auth.userId) {
    return (
      <Page
        section="ACCOUNT"
        heading="You are signed in."
        description="Your session is stored securely on this device and verified with the server. Signing out revokes this session immediately."
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sign out"
          onPress={() => void auth.signOut()}
          style={[
            styles.secondaryButton,
            {
              borderColor: colors.accent,
              backgroundColor: colors.surface,
            },
          ]}
        >
          <Text style={[styles.buttonLabel, { color: colors.accent }]}>
            Sign out
          </Text>
        </Pressable>
        <RouteButton href="/" replace>
          Back to Discover
        </RouteButton>
      </Page>
    );
  }

  const busy = auth.status === 'loading';

  return (
    <Page
      section="ACCOUNT"
      heading="Sign in to Polymatik AI."
      description="Continue with Google in your system browser. Your session token is stored in device hardware security and never shared in page links."
    >
      {auth.error && (
        <Text
          selectable
          accessibilityLiveRegion="polite"
          style={[styles.error, { color: colors.error }]}
        >
          {auth.error}
        </Text>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Continue with Google"
        accessibilityState={{ busy, disabled: busy }}
        disabled={busy}
        onPress={() => void auth.signInWithGoogle()}
        style={({ pressed }) => [
          styles.primaryButton,
          { backgroundColor: pressed ? colors.ink : colors.accent },
        ]}
      >
        {busy ? (
          <ActivityIndicator color={colors.onAccent} />
        ) : (
          <Text style={[styles.buttonLabel, { color: colors.onAccent }]}>
            Continue with Google
          </Text>
        )}
      </Pressable>
      <RouteButton href="/" replace>
        Back to Discover
      </RouteButton>
    </Page>
  );
}

const styles = StyleSheet.create({
  primaryButton: {
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radii.control,
    borderCurve: 'continuous',
  },
  secondaryButton: {
    minHeight: layout.minimumTouchTarget,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
  },
  buttonLabel: {
    ...typography.native.body,
    fontWeight: '600',
  },
  error: {
    ...typography.native.metadata,
  },
});
