import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  evidenceInput,
  type EvidenceCitation,
  type EvidenceResponse,
} from '@polymatik/domain-types/evidence';
import { layout, radii, spacing, typography } from '@polymatik/ui-tokens';
import { isSafeHttpsUrl } from '../catalog';
import { DiscoveryIcon } from './discovery-icon';
import { useDiscoverySession } from './discovery-session';
import { RouteButton } from './route-button';
import { usePalette } from './use-palette';

const serif = Platform.select({
  ios: 'Georgia',
  android: 'serif',
  default: 'serif',
});

type ResearchStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'invalid'
  | 'cancelled'
  | 'unavailable';

function CitationCard({
  citation,
  openingUrl,
  linkErrorId,
  onOpen,
}: {
  citation: EvidenceCitation;
  openingUrl: string | null;
  linkErrorId: string | null;
  onOpen: (key: string, url: string) => void;
}) {
  const { colors } = usePalette();
  const sourceKey = citation.passage_id;
  const licenseKey = `${citation.passage_id}:license`;
  const hasLicenseUrl =
    citation.license_url !== null && isSafeHttpsUrl(citation.license_url);

  return (
    <View
      style={[
        styles.citationCard,
        {
          borderColor: colors.controlBorder,
          backgroundColor: colors.canvas,
        },
      ]}
    >
      <Text selectable style={[styles.quote, { color: colors.ink }]}>
        “{citation.quote}”
      </Text>

      <Text selectable style={[styles.citationTitle, { color: colors.ink }]}>
        {citation.title} · {citation.author}
      </Text>

      <Text selectable style={[styles.metadata, { color: colors.muted }]}>
        Lines {citation.line_start}–{citation.line_end} · {citation.version} ·{' '}
        {citation.license_label}
      </Text>

      <Text selectable style={[styles.metadata, { color: colors.muted }]}>
        {citation.attribution_notice} {citation.changes_notice}
      </Text>

      <View style={styles.linkRow}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Open citation source: ${citation.title}`}
          accessibilityHint="Opens the cited source in your browser"
          accessibilityState={{
            busy: openingUrl === sourceKey,
            disabled: openingUrl !== null,
          }}
          disabled={openingUrl !== null}
          onPress={() => onOpen(sourceKey, citation.url)}
          style={[
            styles.linkButton,
            {
              borderColor: colors.accent,
              backgroundColor: colors.surface,
            },
          ]}
        >
          <DiscoveryIcon name="arrow" color={colors.accent} />
          <Text style={[styles.buttonLabel, { color: colors.accent }]}>
            Open cited source
          </Text>
        </Pressable>

        {hasLicenseUrl && citation.license_url && (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={`Open license terms: ${citation.license_label}`}
            accessibilityState={{
              busy: openingUrl === licenseKey,
              disabled: openingUrl !== null,
            }}
            disabled={openingUrl !== null}
            onPress={() => onOpen(licenseKey, citation.license_url!)}
            style={[
              styles.linkButton,
              {
                borderColor: colors.controlBorder,
                backgroundColor: colors.surface,
              },
            ]}
          >
            <Text style={[styles.metadata, { color: colors.ink }]}>
              License terms
            </Text>
          </Pressable>
        )}
      </View>

      {(linkErrorId === sourceKey || linkErrorId === licenseKey) && (
        <View accessibilityLiveRegion="polite" style={styles.linkError}>
          <Text selectable style={[styles.metadata, { color: colors.error }]}>
            The link could not be opened. You can retry.
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Retry opening link for ${citation.title}`}
            onPress={() =>
              onOpen(
                linkErrorId,
                linkErrorId === licenseKey && citation.license_url
                  ? citation.license_url
                  : citation.url,
              )
            }
            style={styles.retryInline}
          >
            <Text style={[styles.buttonLabel, { color: colors.accent }]}>
              Retry link
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

/** Single-resource source research workspace with validated citations, cancel, and retry. */
export function ResourceResearch({ resourceId }: { resourceId: string }) {
  const { colors } = usePalette();
  const session = useDiscoverySession();
  const signedIn = session.account.signedIn;

  const [question, setQuestion] = useState('');
  const [lastSubmittedQuery, setLastSubmittedQuery] = useState('');
  const [status, setStatus] = useState<ResearchStatus>('idle');
  const [response, setResponse] = useState<EvidenceResponse | null>(null);
  const [openingUrl, setOpeningUrl] = useState<string | null>(null);
  const [linkErrorId, setLinkErrorId] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  // Abort and clear local research state whenever resource or sign-in state changes.
  useEffect(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setQuestion('');
    setLastSubmittedQuery('');
    setStatus('idle');
    setResponse(null);
    setOpeningUrl(null);
    setLinkErrorId(null);
    return () => {
      controllerRef.current?.abort();
      controllerRef.current = null;
    };
  }, [resourceId, signedIn]);

  async function runSearch(rawQuery: string) {
    const parsed = evidenceInput({ resource_id: resourceId, query: rawQuery });
    if (!parsed) {
      setStatus('invalid');
      setResponse(null);
      AccessibilityInfo.announceForAccessibility(
        'Enter a concise question between 1 and 32 words.',
      );
      return;
    }

    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    setLastSubmittedQuery(parsed.query);
    setStatus('loading');
    setLinkErrorId(null);

    const result = await session.account.searchEvidence(
      parsed,
      controller.signal,
    );
    if (controllerRef.current !== controller) return;
    controllerRef.current = null;

    if (result.status === 'aborted') {
      setStatus('cancelled');
      return;
    }
    if (result.status === 'ready') {
      setResponse(result.response);
      setStatus('ready');
      AccessibilityInfo.announceForAccessibility(
        result.response.status === 'evidence'
          ? `Found ${result.response.citations.length} cited source passage${result.response.citations.length === 1 ? '' : 's'}.`
          : 'No matching reviewed passages found.',
      );
      return;
    }
    if (result.status === 'invalid') {
      setStatus('invalid');
      setResponse(null);
      return;
    }
    if (result.status === 'unauthenticated') {
      setStatus('idle');
      setResponse(null);
      return;
    }
    setStatus('unavailable');
    AccessibilityInfo.announceForAccessibility(
      'Source research is unavailable right now.',
    );
  }

  function handleCancel() {
    const active = controllerRef.current;
    if (!active) return;
    controllerRef.current = null;
    active.abort();
    setStatus('cancelled');
    AccessibilityInfo.announceForAccessibility('Search cancelled.');
  }

  async function openExternal(key: string, url: string) {
    if (openingUrl !== null) return;
    if (!isSafeHttpsUrl(url)) {
      setLinkErrorId(key);
      return;
    }
    setOpeningUrl(key);
    setLinkErrorId(null);
    try {
      await Linking.openURL(url);
    } catch {
      setLinkErrorId(key);
      AccessibilityInfo.announceForAccessibility(
        'The citation link could not be opened. You can retry.',
      );
    } finally {
      setOpeningUrl(null);
    }
  }

  if (!signedIn) {
    return (
      <View
        testID="resource-research"
        style={[
          styles.panel,
          {
            backgroundColor: colors.surface,
            borderColor: colors.controlBorder,
          },
        ]}
      >
        <Text style={[styles.eyebrow, { color: colors.teal }]}>
          RESOURCE RESEARCH
        </Text>
        <Text
          accessibilityRole="header"
          style={[styles.heading, { color: colors.ink }]}
        >
          Ask about this resource
        </Text>
        <Text selectable style={[styles.body, { color: colors.muted }]}>
          Sign in to search reviewed source passages for this resource.
          Questions are sent privately as POST requests and are never placed in
          URLs or saved locally.
        </Text>
        {session.auth.configured && (
          <View style={styles.actionRow}>
            <RouteButton href="/sign-in">Sign in</RouteButton>
          </View>
        )}
      </View>
    );
  }

  const retryQuery = lastSubmittedQuery || question;

  return (
    <View
      testID="resource-research"
      style={[
        styles.panel,
        {
          backgroundColor: colors.surface,
          borderColor: colors.controlBorder,
        },
      ]}
    >
      <Text style={[styles.eyebrow, { color: colors.teal }]}>
        RESOURCE RESEARCH
      </Text>
      <Text
        accessibilityRole="header"
        style={[styles.heading, { color: colors.ink }]}
      >
        Ask about this resource
      </Text>
      <Text selectable style={[styles.metadata, { color: colors.muted }]}>
        Returns short, attributable quotations from reviewed passages for this
        single resource. Questions are never added to URLs or saved locally.
      </Text>

      <TextInput
        accessibilityLabel="Ask a question about this resource"
        placeholder="Ask a question about this resource…"
        placeholderTextColor={colors.muted}
        value={question}
        onChangeText={setQuestion}
        maxLength={500}
        returnKeyType="search"
        editable={status !== 'loading'}
        onSubmitEditing={() => void runSearch(question)}
        style={[
          styles.input,
          {
            color: colors.ink,
            borderColor: colors.controlBorder,
            backgroundColor: colors.canvas,
          },
        ]}
      />

      <View style={styles.actionRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Search source evidence"
          accessibilityState={{
            busy: status === 'loading',
            disabled: status === 'loading' || !question.trim(),
          }}
          disabled={status === 'loading' || !question.trim()}
          onPress={() => void runSearch(question)}
          style={({ pressed }) => [
            styles.primaryButton,
            {
              backgroundColor:
                status === 'loading' || !question.trim()
                  ? colors.controlBorder
                  : pressed
                    ? colors.ink
                    : colors.accent,
            },
          ]}
        >
          <Text
            style={[
              styles.buttonLabel,
              {
                color:
                  status === 'loading' || !question.trim()
                    ? colors.muted
                    : colors.onAccent,
              },
            ]}
          >
            {status === 'loading' ? 'Searching…' : 'Ask'}
          </Text>
        </Pressable>

        {status === 'loading' && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cancel research search"
            onPress={handleCancel}
            style={[
              styles.secondaryButton,
              {
                borderColor: colors.controlBorder,
                backgroundColor: colors.canvas,
              },
            ]}
          >
            <DiscoveryIcon name="close" color={colors.ink} />
            <Text style={[styles.buttonLabel, { color: colors.ink }]}>
              Cancel
            </Text>
          </Pressable>
        )}
      </View>

      {status === 'loading' && (
        <View style={styles.loadingRow} accessibilityLiveRegion="polite">
          <ActivityIndicator color={colors.accent} />
          <Text style={[styles.metadata, { color: colors.muted }]}>
            Searching reviewed source passages…
          </Text>
        </View>
      )}

      {status === 'invalid' && (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.metadata, { color: colors.error }]}
        >
          Enter a concise question (1 to 32 words, up to 500 characters).
        </Text>
      )}

      {status === 'cancelled' && (
        <View accessibilityLiveRegion="polite" style={styles.feedbackBlock}>
          <Text style={[styles.body, { color: colors.muted }]}>
            Search cancelled.
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retry research search"
            onPress={() => void runSearch(retryQuery)}
            style={[
              styles.secondaryButton,
              {
                borderColor: colors.accent,
                backgroundColor: colors.canvas,
              },
            ]}
          >
            <DiscoveryIcon name="refresh" color={colors.accent} />
            <Text style={[styles.buttonLabel, { color: colors.accent }]}>
              Retry
            </Text>
          </Pressable>
        </View>
      )}

      {status === 'unavailable' && (
        <View accessibilityLiveRegion="polite" style={styles.feedbackBlock}>
          <Text style={[styles.body, { color: colors.error }]}>
            Source research is unavailable right now.
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retry research search"
            onPress={() => void runSearch(retryQuery)}
            style={[
              styles.secondaryButton,
              {
                borderColor: colors.accent,
                backgroundColor: colors.canvas,
              },
            ]}
          >
            <DiscoveryIcon name="refresh" color={colors.accent} />
            <Text style={[styles.buttonLabel, { color: colors.accent }]}>
              Retry
            </Text>
          </Pressable>
        </View>
      )}

      {status === 'ready' && response && (
        <View accessibilityLiveRegion="polite" style={styles.resultsBlock}>
          {response.status === 'evidence' && (
            <View style={styles.citationList}>
              {response.citations.map((citation) => (
                <CitationCard
                  key={citation.passage_id}
                  citation={citation}
                  openingUrl={openingUrl}
                  linkErrorId={linkErrorId}
                  onOpen={(key, url) => void openExternal(key, url)}
                />
              ))}
            </View>
          )}

          {response.status === 'no_evidence' && (
            <Text selectable style={[styles.body, { color: colors.muted }]}>
              No matching reviewed passages were found for this question.
            </Text>
          )}

          {response.status === 'quotation_unavailable' && (
            <Text selectable style={[styles.body, { color: colors.muted }]}>
              Reviewed passages are not available for this resource yet.
            </Text>
          )}

          <View
            style={[
              styles.limitationsBox,
              { borderColor: colors.controlBorder },
            ]}
          >
            <Text style={[styles.limitationsTitle, { color: colors.ink }]}>
              Limitations
            </Text>
            {response.limitations.map((item) => (
              <Text
                key={item}
                selectable
                style={[styles.metadata, { color: colors.muted }]}
              >
                • {item}
              </Text>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    padding: spacing.lg,
    gap: spacing.md,
  },
  eyebrow: {
    ...typography.native.metadata,
    letterSpacing: 1.5,
  },
  heading: {
    ...typography.native.title,
    fontFamily: serif,
  },
  body: {
    ...typography.native.body,
  },
  metadata: {
    ...typography.native.metadata,
  },
  input: {
    minHeight: layout.minimumTouchTarget,
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    ...typography.native.body,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    alignItems: 'center',
  },
  primaryButton: {
    minHeight: layout.minimumTouchTarget,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  secondaryButton: {
    minHeight: layout.minimumTouchTarget,
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  buttonLabel: {
    ...typography.native.body,
    fontWeight: '600',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  feedbackBlock: {
    gap: spacing.sm,
    alignItems: 'flex-start',
  },
  resultsBlock: {
    gap: spacing.md,
  },
  citationList: {
    gap: spacing.md,
  },
  citationCard: {
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    padding: spacing.md,
    gap: spacing.sm,
  },
  quote: {
    ...typography.native.body,
    fontFamily: serif,
    fontStyle: 'italic',
  },
  citationTitle: {
    ...typography.native.metadata,
    fontWeight: '600',
  },
  linkRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  linkButton: {
    minHeight: layout.minimumTouchTarget,
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  linkError: {
    gap: spacing.xs,
  },
  retryInline: {
    minHeight: layout.minimumTouchTarget,
    justifyContent: 'center',
  },
  limitationsBox: {
    borderLeftWidth: 2,
    paddingLeft: spacing.md,
    gap: spacing.xs,
  },
  limitationsTitle: {
    ...typography.native.metadata,
    fontWeight: '600',
  },
});
