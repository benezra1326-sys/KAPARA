import type { ReactNode } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { hitSlop, radius, space } from '@kapara/design';
import { useTheme } from '../theme';
import { Icon } from './Icon';
import { Text } from './Text';
import { switchThumb } from './switchThumb';

/** Grouped surface with an overline title, used for settings-like lists. */
export function Section({ title, aside, intro, footnote, children }: { title?: string; aside?: ReactNode; intro?: string; footnote?: string; children: ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={{ marginHorizontal: space.lg, marginBottom: space.xl, gap: space.sm }}>
      {title ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, marginHorizontal: space.sm }}>
          <Text variant="overline" tone="textMuted" accessibilityRole="header" style={{ flexShrink: 1 }}>{title}</Text>
          {typeof aside === 'string' ? <Text variant="caption" tone="textSubtle">{aside}</Text> : aside}
        </View>
      ) : null}
      {intro ? <Text variant="caption" tone="textMuted" style={{ marginHorizontal: space.sm }}>{intro}</Text> : null}
      <View style={{ backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, overflow: 'hidden' }}>{children}</View>
      {footnote ? <Text variant="caption" tone="textSubtle" style={{ marginHorizontal: space.sm }}>{footnote}</Text> : null}
    </View>
  );
}

export function Row({ title, value, detail, onPress, first, trailing, accessibilityHint }: {
  title: string; value?: string; detail?: ReactNode; onPress?: () => void; first?: boolean; trailing?: ReactNode; accessibilityHint?: string;
}) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={value ? `${title}, ${value}` : title} accessibilityHint={accessibilityHint}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
        minHeight: hitSlop + 8, paddingHorizontal: space.xl, paddingVertical: space.md, flexDirection: 'row', alignItems: 'center', gap: space.md,
        backgroundColor: pressed || hovered ? c.surfaceAlt : 'transparent', borderTopWidth: first ? 0 : 1, borderTopColor: c.border,
      })}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text>{title}</Text>
        {value ? <Text variant="caption" tone="textMuted" numberOfLines={2}>{value}</Text> : null}
        {detail}
      </View>
      {trailing ?? (onPress ? <Icon name="chevron" size={18} color={c.textSubtle} /> : null)}
    </Pressable>
  );
}

export function SwitchRow({ title, description, value, onValueChange, first }: {
  title: string; description?: string; value: boolean; onValueChange: (v: boolean) => void; first?: boolean;
}) {
  const { c } = useTheme();
  return (
    <View style={{ minHeight: hitSlop + 8, paddingHorizontal: space.xl, paddingVertical: space.md, flexDirection: 'row', alignItems: 'center', gap: space.md, borderTopWidth: first ? 0 : 1, borderTopColor: c.border }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text>{title}</Text>
        {description ? <Text variant="caption" tone="textMuted">{description}</Text> : null}
      </View>
      <Switch value={value} onValueChange={onValueChange} accessibilityLabel={title} accessibilityHint={description}
        trackColor={{ true: c.accent, false: c.textSubtle }} {...switchThumb('#fff')} />
    </View>
  );
}
