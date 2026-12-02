import { Button } from '@heroui/react';
import { SearchX } from 'lucide-react';
import { useNavigate } from 'react-router';
import { EmptyState } from '../../components/EmptyState';
import { t } from '../../i18n';

export function NotFound({ title = t('Страница не найдена') }: { title?: string }) {
  const navigate = useNavigate();
  return (
    <EmptyState
      className="pt-24"
      icon={<SearchX size={20} />}
      title={title}
      description={t('Возможно, она была удалена или ссылка устарела.')}
      actions={<Button variant="secondary" onPress={() => navigate('/projects')}>{t('К проектам')}</Button>}
    />
  );
}
