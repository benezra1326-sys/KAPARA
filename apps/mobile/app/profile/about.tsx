import { ABOUT_GROUPS } from '../../src/me/fields';
import { AnswersPage } from './jewish';

/** "Ma vie": situation, height, job, studies, habits. Personal, not religious; each answer stays optional. */
export default function About() {
  return <AnswersPage groups={ABOUT_GROUPS} title="edit.aboutTitle" intro="edit.aboutIntro" hint="edit.aboutHint" />;
}
