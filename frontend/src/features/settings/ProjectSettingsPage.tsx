import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import {
  Button,
  Card,
  CardContent,
  ConfirmDialog,
  Form,
  FormError,
  InputField,
  NumberField,
  PageHeader,
  Section,
} from '@/components';
import { useCurrentProject, useDeleteProject, useUpdateProject } from '@/features/projects/api';
import { projectNameSchema, type ProjectNameValues } from '@/features/projects/schemas';
import { errorMessage, fieldErrors } from '@/lib/api';
import { useUi } from '@/stores/ui';

// Mirrors backend/src/schemas/project.ts
const whole = (label: string, min: number, max: number) =>
  z
    .number({ error: `Enter ${label}` })
    .int('Use a whole number')
    .min(min, `At least ${min}`)
    .max(max, `At most ${max}`);

const policySchema = z.object({
  maxAttempts: whole('a number of attempts', 1, 8),
  retentionDays: whole('a number of days', 1, 365),
  autoDisableThreshold: whole('a number of failures', 1, 1000),
  autoDisableWindowHours: whole('a number of hours', 1, 720),
});
type PolicyValues = z.infer<typeof policySchema>;

export function ProjectSettingsPage() {
  const project = useCurrentProject();
  const update = useUpdateProject();
  const del = useDeleteProject();
  const navigate = useNavigate();
  const setLast = useUi((s) => s.setLastProject);

  const nameForm = useForm<ProjectNameValues>({
    resolver: zodResolver(projectNameSchema),
    defaultValues: { name: project.name },
  });
  const policyForm = useForm<PolicyValues>({
    resolver: zodResolver(policySchema),
    defaultValues: project.settings,
  });
  // Pick up saved values (and switching projects) without remounting the page.
  useEffect(() => {
    nameForm.reset({ name: project.name });
    policyForm.reset(project.settings);
  }, [project, nameForm, policyForm]);

  return (
    <>
      <PageHeader
        title="Project settings"
        description="Name, delivery policy and data retention for this project."
      />
      <div className="space-y-10">
        <Section title="General">
          <Card>
            <CardContent>
              <Form
                form={nameForm}
                className="max-w-md"
                onSubmit={(v) =>
                  update.mutate(
                    { name: v.name },
                    {
                      onSuccess: () => toast.success('Project renamed'),
                      onError: (e) =>
                        nameForm.setError('root.server', { message: errorMessage(e) }),
                    },
                  )
                }
              >
                <InputField<ProjectNameValues> name="name" label="Project name" required />
                <FormError message={nameForm.formState.errors.root?.server?.message} />
                <Button
                  type="submit"
                  loading={update.isPending && nameForm.formState.isSubmitting}
                  disabled={!nameForm.formState.isDirty}
                >
                  Save name
                </Button>
              </Form>
            </CardContent>
          </Card>
        </Section>

        <Section title="Delivery policy" description="Applies to every endpoint in this project.">
          <Card>
            <CardContent>
              <Form
                form={policyForm}
                className="max-w-lg space-y-5"
                onSubmit={(v) =>
                  update.mutate(
                    { settings: v },
                    {
                      onSuccess: () => toast.success('Policy saved'),
                      onError: (e) => {
                        const issues = fieldErrors(e);
                        for (const i of issues) {
                          const f = i.path.split('.').pop() as keyof PolicyValues;
                          if (f in v) policyForm.setError(f, { message: i.message });
                        }
                        if (!issues.length)
                          policyForm.setError('root.server', { message: errorMessage(e) });
                      },
                    },
                  )
                }
              >
                <NumberField<PolicyValues>
                  name="maxAttempts"
                  label="Maximum attempts"
                  suffix="attempts (1 to 8)"
                  min={1}
                  max={8}
                />
                <p className="-mt-2 text-[13px] text-muted-foreground">
                  Attempts are spaced at 5 seconds, 5 minutes, 30 minutes, 2 hours, 5 hours, then 10
                  hours. After the last one the delivery is marked dead.
                </p>
                <NumberField<PolicyValues>
                  name="retentionDays"
                  label="Retention"
                  suffix="days"
                  min={1}
                  max={365}
                />
                <p className="-mt-2 text-[13px] text-muted-foreground">
                  Events, deliveries and attempts are deleted automatically after this long.
                  Changing it also applies to existing data.
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <NumberField<PolicyValues>
                    name="autoDisableThreshold"
                    label="Auto-disable after"
                    suffix="failures in a row"
                    min={1}
                    max={1000}
                  />
                  <NumberField<PolicyValues>
                    name="autoDisableWindowHours"
                    label="…within"
                    suffix="hours"
                    min={1}
                    max={720}
                  />
                </div>
                <FormError message={policyForm.formState.errors.root?.server?.message} />
                <Button
                  type="submit"
                  loading={update.isPending && policyForm.formState.isSubmitting}
                  disabled={!policyForm.formState.isDirty}
                >
                  Save policy
                </Button>
              </Form>
            </CardContent>
          </Card>
        </Section>

        <Section title="Danger zone">
          <Card className="border-danger/30">
            <CardContent className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-sm font-medium">Delete this project</h3>
                <p className="max-w-lg text-sm text-muted-foreground">
                  Permanently deletes its API keys, endpoints, events and delivery logs. This cannot
                  be undone.
                </p>
              </div>
              <ConfirmDialog
                trigger={<Button variant="danger">Delete project…</Button>}
                destructive
                title={`Delete ${project.name}?`}
                description="Everything in this project is removed immediately, and its API keys stop working."
                confirmText={project.name}
                confirmLabel="Delete project"
                onConfirm={async () => {
                  try {
                    await del.mutateAsync();
                    setLast(null);
                    toast.success('Project deleted');
                    void navigate('/app', { replace: true });
                  } catch (e) {
                    toast.error(errorMessage(e));
                    throw e;
                  }
                }}
              />
            </CardContent>
          </Card>
        </Section>
      </div>
    </>
  );
}
