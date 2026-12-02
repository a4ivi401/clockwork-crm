import { Button, Input, Label, Switch, TextArea, TextField } from '@heroui/react';
import { useEffect, useState } from 'react';
import { useMe, useSaveProject, type ProjectInput } from '../../api/hooks';
import type { Project } from '../../api/types';
import { AppModal } from '../../components/AppModal';
import { ColorPicker, PROJECT_COLORS } from '../../components/ColorPicker';
import { toastError } from '../../lib/errors';
import { parseNumber } from '../../lib/format';
import { t } from '../../i18n';

interface Props {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  project?: Project | null;
  onSaved?: (p: Project) => void;
  onDelete?: () => void;
}

const empty = (): ProjectInput => ({ name: '', clientName: '', description: '', color: PROJECT_COLORS[1]!, hourlyRate: null });

/** Create / edit project (frame 10). */
export function ProjectFormModal({ isOpen, onOpenChange, project, onSaved, onDelete }: Props) {
  const { data: me } = useMe();
  const save = useSaveProject();
  const [form, setForm] = useState<ProjectInput>(empty);
  const [ownRate, setOwnRate] = useState(false);
  const [rateText, setRateText] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const v = project
      ? { name: project.name, clientName: project.clientName, description: project.description, color: project.color, hourlyRate: project.hourlyRate }
      : empty();
    setForm(v);
    setOwnRate(v.hourlyRate !== null);
    setRateText(v.hourlyRate !== null ? String(v.hourlyRate) : String(me?.hourlyRate ?? ''));
  }, [isOpen, project, me?.hourlyRate]);

  const rate = parseNumber(rateText);
  const valid = form.name.trim().length > 0 && (!ownRate || (rate !== null && rate >= 0));

  const submit = () => {
    if (!valid) return;
    save.mutate(
      { ...form, id: project?.id, hourlyRate: ownRate ? rate : null },
      {
        onSuccess: (p) => {
          onOpenChange(false);
          onSaved?.(p);
        },
        onError: (e) => toastError(e, t('Не удалось сохранить проект')),
      },
    );
  };

  const set = <K extends keyof ProjectInput>(k: K) => (v: ProjectInput[K]) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <AppModal
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={project ? t('Редактировать проект') : t('Новый проект')}
      width={520}
      isDismissable={false}
      footer={
        <>
          {project && onDelete && (
            <button type="button" onClick={onDelete} className="mr-auto text-[13px] font-medium text-timer hover:underline">
              {t('Удалить проект')}
            </button>
          )}
          <Button variant="secondary" onPress={() => onOpenChange(false)}>{t('Отмена')}</Button>
          <Button isPending={save.isPending} isDisabled={!valid} onPress={submit}>
            {project ? t('Сохранить') : t('Создать')}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <TextField value={form.name} onChange={set('name')} autoFocus isRequired>
          <Label className="text-xs font-medium text-ink-2">{t('Название')}</Label>
          <Input placeholder={t('Например, Редизайн сайта')} />
        </TextField>
        <TextField value={form.clientName} onChange={set('clientName')}>
          <Label className="text-xs font-medium text-ink-2">{t('Клиент (заказчик в отчёте)')}</Label>
          <Input placeholder={t('ТОВ «Компанія»')} />
        </TextField>
        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium text-ink-2">{t('Цвет')}</span>
          <ColorPicker value={form.color} onChange={set('color')} />
        </div>
        <div className="flex flex-col gap-3 rounded-[10px] border border-line px-3.5 py-3">
          <div className="flex items-center gap-4">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[13px] font-medium">{t('Своя ставка для проекта')}</span>
              <span className="text-xs text-ink-3">
                {ownRate ? t('Используется в отчётах этого проекта') : t('Сейчас используется ставка из профиля — ${rate}/ч', { rate: me?.hourlyRate ?? 0 })}
              </span>
            </div>
            <Switch isSelected={ownRate} onChange={setOwnRate} aria-label={t('Своя ставка для проекта')}>
              {/* Switch.Content is the clickable part in HeroUI v3 — without it the switch is inert */}
              <Switch.Content>
                <Switch.Control>
                  <Switch.Thumb />
                </Switch.Control>
              </Switch.Content>
            </Switch>
          </div>
          {ownRate && (
            <TextField value={rateText} onChange={setRateText} isInvalid={rate === null}>
              <Label className="sr-only">{t('Ставка')}</Label>
              <div className="flex items-center gap-2">
                <Input inputMode="decimal" className="num w-32" />
                <span className="text-sm text-ink-2">{t('$ / час')}</span>
              </div>
            </TextField>
          )}
        </div>
        <TextField value={form.description} onChange={set('description')}>
          <Label className="text-xs font-medium text-ink-2">{t('Описание')}</Label>
          <TextArea rows={3} placeholder={t('Необязательно')} />
        </TextField>
        <button type="submit" hidden />
      </form>
    </AppModal>
  );
}
