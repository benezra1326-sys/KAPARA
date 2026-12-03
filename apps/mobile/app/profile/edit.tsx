import { router, type Href } from 'expo-router';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { space } from '@kapara/design';
import { ABOUT_FIELDS, answerLabel, JEWISH_FIELDS, MAX_PROMPTS } from '../../src/me/fields';
import { aboutAnswered, GOOD_PHOTOS, jewishAnswered } from '../../src/me/completion';
import { nameAndAge } from '../../src/me/identity';
import { useMe } from '../../src/me/store';
import { useTheme } from '../../src/theme';
import { SaveStatus } from '../../src/cloud/SaveStatus';
import { Button, Completion, Icon, PhotoGrid, Row, Screen, Section, Text } from '../../src/ui';

const formatBirth = (d: string) => d.split('-').reverse().join('/');
const PHOTO_SLOTS = 6;

/**
 * "Mon profil": what others see, in four numbered steps (photos, l'essentiel,
 * questions, vie juive), each with its progress, and the next step on top.
 * Vie juive opens its own page so this one stays short. Who the member is
 * looking for lives in "Qui je recherche", linked at the bottom.
 */
export default function EditProfile() {
  const { t } = useTranslation();
  const me = useMe();
  const { c } = useTheme();
  const go = (href: Href) => () => router.push(href);
  const photos = me.photos.length;
  const basicsDone = !!me.firstName && !!me.headline.trim() && me.languages.length > 0;
  const answered = jewishAnswered(me);
  const about = aboutAnswered(me);
  const shared = JEWISH_FIELDS.filter((f) => { const v = me.jewishLife[f.key]; return !!v && v.visibility !== 'private' && v.value !== null && !v.preferNotToSay; }).length;
  const lock = <Icon name="lock" size={18} color={c.textSubtle} />;

  return (
    <Screen back="back" title={t('edit.title')} subtitle={nameAndAge(me) || undefined}
      right={<Button kind="ghost" label={t('edit.preview')} onPress={go('/profile/preview')} />}>
      <SaveStatus />
      <View style={{ marginHorizontal: space.xl, marginBottom: space.xl }}>
        <Completion />
      </View>

      <Section title={t('edit.step', { n: 1, name: t('edit.photos') })} aside={t('edit.count', { n: photos, max: PHOTO_SLOTS })}
        intro={t('edit.photosIntro', { good: GOOD_PHOTOS })}>
        <PhotoGrid />
      </Section>

      <Section title={t('edit.step', { n: 2, name: t('edit.essentials') })} aside={basicsDone ? <Done /> : t('edit.empty')} footnote={t('ux.accountFootnote')}>
        <Row first title={t('basics.firstName')} value={me.firstName || t('edit.empty')} onPress={go('/profile/basics')} />
        <Row title={t('basics.headline')} value={me.headline || t('edit.headlineEmpty')} onPress={go('/profile/basics')} />
        <Row title={t('basics.languages')} value={me.languages.map((l) => t(`lang.${l}`)).join(', ') || t('edit.empty')} onPress={go('/profile/basics')} />
        <Row title={t('ux.birthDate')} value={me.birthDate ? `${formatBirth(me.birthDate)} · ${t('ux.onlyAgeShown')}` : t('edit.empty')} onPress={go('/profile/basics')} trailing={lock} />
        <Row title={t('basics.gender')} value={me.gender ? t(`basics.genders.${me.gender}`) : t('edit.empty')} onPress={go('/profile/basics')} trailing={lock} />
        <Row title={t('edit.aboutRow')} onPress={go('/profile/about')}
          value={about ? ABOUT_FIELDS.filter((f) => me.jewishLife[f.key]?.value != null).map((f) => answerLabel(t, f, me.jewishLife[f.key])).join(' · ') : t('edit.aboutNone')} />
      </Section>

      <Section title={t('edit.step', { n: 3, name: t('edit.prompts') })} aside={t('edit.count', { n: me.prompts.length, max: MAX_PROMPTS })}
        intro={t('edit.promptsIntro')}>
        {me.prompts.map((p, i) => (
          <Row key={p.id} first={i === 0} title={t(`prompts.${p.id}`)} value={p.answer} onPress={() => router.push({ pathname: '/profile/prompt', params: { slot: String(i) } })} />
        ))}
        {Array.from({ length: MAX_PROMPTS - me.prompts.length }, (_, i) => (
          <Row key={`empty-${i}`} first={!me.prompts.length && i === 0} title={t('edit.promptSlot', { n: me.prompts.length + i + 1 })}
            value={t('edit.promptSlotHint')} onPress={go('/profile/prompt')} trailing={<Text tone="accent" variant="heading">＋</Text>} />
        ))}
      </Section>

      <Section title={t('edit.step', { n: 4, name: t('jewishLife.sectionTitle') })} aside={t('edit.optional')} intro={t('edit.jewishIntro')}>
        <Row first title={t('edit.jewishRow')} onPress={go('/profile/jewish')}
          value={answered ? t('edit.jewishCount', { n: answered, total: JEWISH_FIELDS.length, shared }) : t('edit.jewishNone')} />
      </Section>

      <Section title={t('edit.next')}>
        <Row first title={t('edit.seeAsOthers')} value={t('edit.seeAsOthersHint')} onPress={go('/profile/preview')} />
        <Row title={t('me.preferences')} value={t('edit.seekingHint')} onPress={go('/preferences')} />
        <Row title={t('me.privacy')} value={t('edit.privacyHint')} onPress={go('/settings/privacy')} />
      </Section>
    </Screen>
  );
}

function Done() {
  const { t } = useTranslation();
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Icon name="check" size={14} color={c.accent} />
      <Text variant="caption" tone="accent">{t('edit.done')}</Text>
    </View>
  );
}
