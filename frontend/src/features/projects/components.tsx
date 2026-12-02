import { zodResolver } from '@hookform/resolvers/zod';
import { Check, ChevronsUpDown, Plus } from '@/components/icons';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Form,
  FormError,
  InputField,
} from '@/components';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/api';
import { useCreateProject, useProjects } from './api';
import { projectNameSchema, type ProjectNameValues } from './schemas';

export function CreateProjectDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const create = useCreateProject();
  const form = useForm<ProjectNameValues>({
    resolver: zodResolver(projectNameSchema),
    defaultValues: { name: '' },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) form.reset();
        onOpenChange(o);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New project</DialogTitle>
          <DialogDescription>
            A project holds its own API keys, endpoints and delivery logs.
          </DialogDescription>
        </DialogHeader>
        <Form
          form={form}
          onSubmit={(values) =>
            create.mutate(values, {
              onSuccess: (project) => {
                toast.success(`Created ${project.name}`);
                onOpenChange(false);
                form.reset();
                void navigate(`/p/${project.id}`);
              },
              onError: (err) => form.setError('root.server', { message: errorMessage(err) }),
            })
          }
        >
          <InputField<ProjectNameValues>
            name="name"
            label="Name"
            placeholder="Acme production"
            required
          />
          <FormError message={form.formState.errors.root?.server?.message} />
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={create.isPending}>
              Create project
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

/** Sidebar project switcher. In the collapsed sidebar it shrinks to the project's initial. */
export function ProjectSwitcher({
  currentId,
  collapsed,
  onNavigate,
}: {
  currentId: string;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const { data: projects = [] } = useProjects();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const current = projects.find((p) => p.id === currentId);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`Project: ${current?.name ?? ''}. Switch project`}
            className={cn(
              'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent',
              collapsed && 'justify-center px-0',
            )}
          >
            {/* The letter is CSS content, not text, so the visible label stays just the project name. */}
            <span
              aria-hidden
              data-letter={current?.name.charAt(0) ?? '?'}
              className="flex size-6 shrink-0 items-center justify-center rounded bg-secondary text-xs font-semibold uppercase after:content-[attr(data-letter)]"
            />
            {!collapsed && (
              <>
                <span className="min-w-0 flex-1 truncate font-medium">{current?.name}</span>
                <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </>
            )}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-60">
          <DropdownMenuLabel>Projects</DropdownMenuLabel>
          {projects.map((p) => (
            <DropdownMenuItem
              key={p.id}
              onSelect={() => {
                onNavigate?.();
                void navigate(`/p/${p.id}`);
              }}
            >
              <span className="truncate">{p.name}</span>
              {p.id === currentId && <Check className="ml-auto" aria-label="Current project" />}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setCreating(true)}>
            <Plus aria-hidden /> New project
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <CreateProjectDialog open={creating} onOpenChange={setCreating} />
    </>
  );
}
