import { ListRow } from '../../components/List';
import { Meta } from '../../components/Meta';
import { Thumbnail } from '../../components/Thumbnail';
import { TopicList } from '../../components/TopicTag';
import { usePerson } from '../../components/usePerson';
import { excerptOf, QuestionState } from './present';
import type { Question } from './queries';

/** One question in a list: its woven picture, the problem, its answers, its subjects and who asks. */
export function QuestionRow({ question }: { question: Question }) {
  const { name } = usePerson(question.author);
  const excerpt = excerptOf(question.body_md);
  return (
    <ListRow
      title={question.title}
      href={`/questions/${question.id}`}
      headingLevel={2}
      titleLang={question.lang}
      lead={<Thumbnail name={question.title} tags={question.tags} kind="question" />}
      {...(excerpt ? { excerpt } : {})}
      meta={
        <Meta>
          <QuestionState question={question} />
          {question.tags.length > 0 ? <TopicList ids={question.tags} /> : null}
          <span>{name}</span>
        </Meta>
      }
    />
  );
}
