import { useSyncExternalStore } from 'react';
import { Alert, type AlertButton, Platform, View } from 'react-native';
import { space } from '@kapara/design';
import { Button } from './Button';
import { Sheet } from './Sheet';
import { Text } from './Text';

/**
 * Same call as React Native's Alert.alert, but it also works on the web, where
 * react-native-web's Alert shows nothing (a report, a block or a withdrawal of
 * consent would silently do nothing). Native: the system alert. Web: a sheet.
 * Needs <DialogHost /> once at the root.
 */
type Pending = { title: string; message?: string; buttons: AlertButton[] };
let current: Pending | null = null;
const listeners = new Set<() => void>();
const set = (p: Pending | null) => { current = p; listeners.forEach((l) => l()); };

export function showDialog(title: string, message?: string, buttons?: AlertButton[]) {
  if (Platform.OS !== 'web') { Alert.alert(title, message, buttons); return; }
  set({ title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }] });
}

export function DialogHost() {
  const d = useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => current, () => null);
  if (!d) return null;
  const cancel = d.buttons.find((b) => b.style === 'cancel');
  const close = () => { set(null); cancel?.onPress?.(); };
  // The safe choice (cancel) last, at the bottom, like an iOS action sheet.
  const ordered = [...d.buttons.filter((b) => b.style !== 'cancel'), ...(cancel ? [cancel] : [])];
  return (
    <Sheet visible onClose={close}>
      <View style={{ gap: space.sm }} accessibilityRole="alert">
        <Text variant="title">{d.title}</Text>
        {d.message ? <Text tone="textMuted">{d.message}</Text> : null}
      </View>
      <View style={{ gap: space.sm }}>
        {ordered.map((b, i) => (
          <Button key={`${i}-${b.text}`} label={b.text ?? 'OK'}
            kind={b.style === 'cancel' ? 'ghost' : b.style === 'destructive' ? 'accent' : i === 0 ? 'primary' : 'secondary'}
            onPress={() => { set(null); b.onPress?.(); }} />
        ))}
      </View>
    </Sheet>
  );
}
