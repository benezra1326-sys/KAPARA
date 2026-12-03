import { router } from 'expo-router';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { space } from '@kapara/design';
import { FIELD_GROUPS, answerLabel, shown, type FieldMeta } from '../../src/me/fields';
import { useMe, type SensitiveField } from '../../src/me/store';
import { SaveStatus } from '../../src/cloud/SaveStatus';
import { Row, Screen, Section, Text, VisibilityTag } from '../../src/ui';

/**
 * Vie juive, on its own page (it used to fill half of "Mon profil"). Every
 * answer is optional and private by default; each row shows who sees it.
 * Turning an answer into a search criterion happens in "Qui je recherche".
 */
export default function JewishLife() {
  return <AnswersPage groups={FIELD_GROUPS} title="jewishLife.sectionTitle" intro="jewishLife.sectionIntro" hint="jewishLife.pageHint" />;
}

/** One page of answers, grouped; shared by Vie juive and Ma vie. */
export function AnswersPage({ groups, title, intro, hint }: { groups: typeof FIELD_GROUPS; title: string; intro: string; hint: string }) {
  const { t } = useTranslation();
  const me = useMe();
  return (
    <Screen back="back" title={t(title)}>
      <SaveStatus />
      <View style={{ marginHorizontal: space.xl, marginBottom: space.xl, gap: space.sm }}>
        <Text tone="textMuted">{t(intro)}</Text>
        <Text variant="caption" tone="textSubtle">{t(hint)}</Text>
      </View>
      {groups.map((g) => (
        <Section key={g.id} title={t(`jl.groups.${g.id}`)}>
          {g.fields.filter((f) => shown(f, me.jewishLife)).map((f, i) => <JLRow key={f.key} meta={f} field={me.jewishLife[f.key]} first={i === 0} />)}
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
