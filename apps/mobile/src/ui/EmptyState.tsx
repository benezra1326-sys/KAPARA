import { View } from 'react-native';
import { palette, shadow, space } from '@kapara/design';
import { Button } from './Button';
import { useTheme } from '../theme';
import { Icon } from './Icon';
import { Text } from './Text';

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: { label: string; onPress: () => void } }) {
  const { c } = useTheme();
  return (
    <View style={{ padding: space.xxl, gap: space.md, alignItems: 'center' }} accessibilityRole="summary">
      {/* The light: an amber disc that glows, the flame inside it. */}
      <View style={[{ width: 72, height: 72, borderRadius: 36, backgroundColor: palette.amber, alignItems: 'center', justifyContent: 'center', marginBottom: space.sm }, shadow.glow]}>
        <Icon name="sparkle" size={34} color={palette.cream} filled />
      </View>
      <Text variant="heading" style={{ textAlign: 'center' }}>{title}</Text>
      {body ? <Text tone="textMuted" style={{ textAlign: 'center' }}>{body}</Text> : null}
      {action ? <View style={{ marginTop: space.md }}><Button label={action.label} onPress={action.onPress} /></View> : null}
    </View>
  );
}
