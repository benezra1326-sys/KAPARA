import { router } from 'expo-router';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { space } from '@kapara/design';
import { FIELD_GROUPS, answerLabel, type FieldMeta } from '../../src/me/fields';
import { useMe, type SensitiveField } from '../../src/me/store';
import { SaveStatus } from '../../src/cloud/SaveStatus';
import { Row, Screen, Section, Text, VisibilityTag } from '../../src/ui';

/**
 * Vie juive, on its own page (it used to fill half of "Mon profil"). Every
 * answer is optional and private by default; each row shows who sees it.
 * Turning an answer into a search criterion happens in "Qui je recherche".
 */
export default function JewishLife() {
  const { t } = useTranslation();
  const me = useMe();
  return (
    <Screen back="back" title={t('jewishLife.sectionTitle')}>
      <SaveStatus />
      <View style={{ marginHorizontal: space.xl, marginBottom: space.xl, gap: space.sm }}>
        <Text tone="textMuted">{t('jewishLife.sectionIntro')}</Text>
        <Text variant="caption" tone="textSubtle">{t('jewishLife.pageHint')}</Text>
      </View>
      {FIELD_GROUPS.map((g) => (
        <Section key={g.id} title={t(`jl.groups.${g.id}`)}>
          {g.fields.map((f, i) => <JLRow key={f.key} meta={f} field={me.jewishLife[f.key]} first={i === 0} />)}
        </Section>
      ))}
      <Section>
        <Row first title={t('me.preferences')} value={t('jewishLife.toCriteria')} onPress={() => router.push('/preferences')} />
      </Section>
    </Screen>
  );
}

function JLRow({ meta, field, first }: { meta: FieldMeta; field?: SensitiveField; first: boolean }) {
  const { t } = useTranslation();
  const answered = !!field && !field.preferNotToSay && field.value !== null;
  return (
    <Row first={first} title={t(`jl.short.${meta.key}`)} value={answerLabel(t, meta, field)}
      detail={answered ? <VisibilityTag value={field.visibility} used={field.useForMatching} /> : null}
      onPress={() => router.push({ pathname: '/profile/field/[key]', params: { key: meta.key } })} />
  );
}
