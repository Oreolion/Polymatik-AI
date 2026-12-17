import { SymbolView } from 'expo-symbols';

const names = {
  bookmark: { ios: 'bookmark', android: 'bookmark_border' },
  saved: { ios: 'bookmark.fill', android: 'bookmark' },
  arrow: { ios: 'arrow.up.right', android: 'north_east' },
  chevron: { ios: 'chevron.right', android: 'chevron_right' },
  close: { ios: 'xmark', android: 'close' },
  refresh: { ios: 'arrow.clockwise', android: 'refresh' },
  sun: { ios: 'sun.max', android: 'light_mode' },
  moon: { ios: 'moon', android: 'dark_mode' },
} as const;

export function DiscoveryIcon({
  name,
  color,
}: {
  name: keyof typeof names;
  color: string;
}) {
  return (
    <SymbolView
      name={names[name]}
      tintColor={color}
      size={20}
      accessible={false}
      importantForAccessibility="no"
    />
  );
}
