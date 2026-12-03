import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { radius, space } from '@kapara/design';
import { useTheme } from '../theme';

/** Bottom sheet over a dimmed backdrop. Tap outside or system back to dismiss. Never wider than 600. */
/** `scroll`: long content (consent, legal text) scrolls inside the sheet instead of being cut off on small phones. */
export function Sheet({ visible, onClose, children, scroll }: { visible: boolean; onClose: () => void; children: ReactNode; scroll?: boolean }) {
  const { c } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(26,17,24,0.48)' }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('ui.close')} />
        <View accessibilityViewIsModal style={{ backgroundColor: c.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: space.xl, paddingBottom: insets.bottom + space.xl, gap: space.lg, maxHeight: '90%',
          // Tablet and desktop: a centred sheet of readable width, not a full-width band.
          width: '100%', maxWidth: 600, alignSelf: 'center' }}>
          <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: c.border }} />
          {scroll ? (
            <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ gap: space.lg }} showsVerticalScrollIndicator>
              {children}
            </ScrollView>
          ) : children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
