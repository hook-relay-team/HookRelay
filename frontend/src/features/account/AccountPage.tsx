import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import {
  Button,
  Card,
  CardContent,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Form,
  FormError,
  InputField,
  KeyValueList,
  PageHeader,
  Section,
} from '@/components';
import {
  useChangePassword,
  useDeleteAccount,
  useSession,
  useUpdateProfile,
} from '@/features/auth/api';
import {
  changePasswordSchema,
  profileSchema,
  type ChangePasswordValues,
  type ProfileValues,
} from '@/features/auth/schemas';
import { errorMessage } from '@/lib/api';
import { useUi } from '@/stores/ui';

const deleteSchema = z.object({
  password: z.string().min(1, 'Enter your password to confirm'),
  confirm: z.literal('delete my account', { error: 'Type “delete my account” exactly' }),
});
type DeleteValues = z.infer<typeof deleteSchema>;

function DeleteAccountDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const del = useDeleteAccount();
  const navigate = useNavigate();
  const setLast = useUi((s) => s.setLastProject);
  const form = useForm<DeleteValues>({
    resolver: zodResolver(deleteSchema),
    defaultValues: { password: '', confirm: '' as never },
  });
  useEffect(() => {
    if (open) form.reset({ password: '', confirm: '' as never });
  }, [open, form]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete your account?</DialogTitle>
          <DialogDescription>
            This permanently deletes your account, every project you own, and all of their keys,
            endpoints and logs. It cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <Form
          form={form}
          onSubmit={(v) =>
            del.mutate(
              { password: v.password },
              {
                onSuccess: () => {
                  setLast(null);
                  toast.success('Your account was deleted');
                  void navigate('/', { replace: true });
                },
                onError: (e) => form.setError('root.server', { message: errorMessage(e) }),
              },
            )
          }
        >
          <InputField<DeleteValues>
            name="password"
            label="Password"
            type="password"
            autoComplete="current-password"
            required
          />
          <InputField<DeleteValues>
            name="confirm"
            label="Type “delete my account” to confirm"
            required
          />
          <FormError message={form.formState.errors.root?.server?.message} />
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={del.isPending}>
              Delete account
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

export function AccountPage() {
  const { data: user } = useSession();
  const updateProfile = useUpdateProfile();
  const changePassword = useChangePassword();
  const [deleting, setDeleting] = useState(false);

  const profileForm = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { name: user?.name ?? '' },
  });
  const passwordForm = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirm: '' },
  });
  useEffect(() => {
    if (user) profileForm.reset({ name: user.name });
  }, [user, profileForm]);

  if (!user) return null;
  return (
    <>
      <PageHeader title="Account" description="Your profile and sign-in details." />
      <div className="space-y-10">
        <Section title="Profile">
          <Card>
            <CardContent className="space-y-5">
              <KeyValueList
                items={[
                  { label: 'Email', value: user.email },
                  {
                    label: 'Email status',
                    value: user.emailVerified ? 'Verified' : 'Not verified yet',
                  },
                ]}
              />
              <Form
                form={profileForm}
                className="max-w-md"
                onSubmit={(v) =>
                  updateProfile.mutate(v, {
                    onSuccess: () => toast.success('Profile updated'),
                    onError: (e) =>
                      profileForm.setError('root.server', { message: errorMessage(e) }),
                  })
                }
              >
                <InputField<ProfileValues> name="name" label="Name" autoComplete="name" required />
                <FormError message={profileForm.formState.errors.root?.server?.message} />
                <Button
                  type="submit"
                  loading={updateProfile.isPending}
                  disabled={!profileForm.formState.isDirty}
                >
                  Save name
                </Button>
              </Form>
            </CardContent>
          </Card>
        </Section>

        <Section title="Password">
          <Card>
            <CardContent>
              <Form
                form={passwordForm}
                className="max-w-md"
                onSubmit={(v) =>
                  changePassword.mutate(
                    { currentPassword: v.currentPassword, newPassword: v.newPassword },
                    {
                      onSuccess: () => {
                        toast.success('Password changed');
                        passwordForm.reset();
                      },
                      onError: (e) =>
                        passwordForm.setError('root.server', { message: errorMessage(e) }),
                    },
                  )
                }
              >
                <InputField<ChangePasswordValues>
                  name="currentPassword"
                  label="Current password"
                  type="password"
                  autoComplete="current-password"
                  required
                />
                <InputField<ChangePasswordValues>
                  name="newPassword"
                  label="New password"
                  type="password"
                  autoComplete="new-password"
                  required
                  description="At least 8 characters."
                />
                <InputField<ChangePasswordValues>
                  name="confirm"
                  label="Confirm new password"
                  type="password"
                  autoComplete="new-password"
                  required
                />
                <FormError message={passwordForm.formState.errors.root?.server?.message} />
                <Button type="submit" loading={changePassword.isPending}>
                  Change password
                </Button>
              </Form>
            </CardContent>
          </Card>
        </Section>

        <Section title="Danger zone">
          <Card className="border-danger/30">
            <CardContent className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-sm font-medium">Delete account</h3>
                <p className="max-w-lg text-sm text-muted-foreground">
                  Removes your account and every project you own, permanently.
                </p>
              </div>
              <Button variant="danger" onClick={() => setDeleting(true)}>
                Delete account…
              </Button>
            </CardContent>
          </Card>
        </Section>
      </div>
      <DeleteAccountDialog open={deleting} onOpenChange={setDeleting} />
    </>
  );
}
