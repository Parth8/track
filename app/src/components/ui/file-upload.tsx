"use client";

import { ark } from "@ark-ui/react/factory";
import {
  FileUpload as ArkFileUpload,
  useFileUploadContext as useArkFileUploadContext,
} from "@ark-ui/react/file-upload";
import { FileIcon, UploadIcon, XIcon } from "lucide-react";
import type React from "react";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export const useFileUploadContext = useArkFileUploadContext;
/** Reads the nearest `FileUpload`'s state, as `useFileUploadContext` does. */
export const useFileUpload = useArkFileUploadContext;

/** Why a file was refused: the type, the size, or one file too many. */
export type FileRejectionReason =
  | "file-type"
  | "file-too-large"
  | "file-too-small"
  | "too-many-files"
  | (string & {});

/** A file the upload refused, with every reason it failed. */
export interface FileRejection {
  file: File;
  reasons: FileRejectionReason[];
}

/** Ark's error codes, as `onReject` names them. */
const REJECTION_REASONS: Record<string, FileRejectionReason> = {
  FILE_INVALID_TYPE: "file-type",
  FILE_TOO_LARGE: "file-too-large",
  FILE_TOO_SMALL: "file-too-small",
  TOO_MANY_FILES: "too-many-files",
};

/** Why the files changed, as far as Ark tells: added, or one removed. */
export type FileInputValueChangeReason =
  | "picker"
  | "drop"
  | "paste"
  | "remove-press"
  | "reset"
  | "imperative";

/** What `onValueChange` gets beside the files: what the change added and removed. */
export interface FileInputValueChangeDetails {
  added: File[];
  /** Kept for UI SDK's shape: Ark's change has already happened. */
  cancel: () => void;
  reason: FileInputValueChangeReason;
  rejected: FileRejection[];
  removed: File[];
}

/** Focuses a file upload from anywhere: pass it as the upload's `controller`. */
export interface FileInputController {
  /** Focuses the upload's button, or its drop zone. */
  focus: () => void;
}

/** The upload each controller focuses, set by the upload it's passed to. */
const controlledUploads = new WeakMap<FileInputController, HTMLElement>();

/** Makes a controller: `useState(createFileInputController)`. */
export const createFileInputController = (): FileInputController => {
  const controller: FileInputController = {
    focus: () =>
      controlledUploads
        .get(controller)
        ?.querySelector<HTMLElement>(
          '[data-part="trigger"], [data-part="dropzone"]'
        )
        ?.focus(),
  };
  return controller;
};

interface FileUploadProps
  extends Omit<
    React.ComponentProps<typeof ArkFileUpload.Root>,
    "defaultValue"
  > {
  /** A controller from `createFileInputController`, to focus the upload from anywhere. */
  controller?: FileInputController;
  /** The files it starts with, as Ark's `defaultAcceptedFiles`. */
  defaultValue?: File[];
  /** The largest file taken, in bytes, as Ark's `maxFileSize`. */
  maxSize?: number;
  /** The smallest file taken, in bytes, as Ark's `minFileSize`. */
  minSize?: number;
  /** Whether it takes several files (up to `maxFiles`), or one that replaces the last. */
  multiple?: boolean;
  /**
   * Called with the files refused, each with why (`"file-type"`,
   * `"file-too-large"`…): Ark's `onFileReject` in words a message can key
   * on. Both run when both are given.
   */
  onReject?: (rejected: FileRejection[]) => void;
  /**
   * Called with every file it holds when they change, and what the change
   * added and removed: Ark's `onFileAccept`, with the difference.
   */
  onValueChange?: (files: File[], details: FileInputValueChangeDetails) => void;
  /** The files, to control them, as Ark's `acceptedFiles`. */
  value?: File[];
}

export const FileUpload = (props: FileUploadProps) => {
  const {
    className,
    children,
    controller,
    defaultValue,
    maxSize,
    minSize,
    multiple,
    onFileAccept,
    onFileReject,
    onReject,
    onValueChange,
    value,
    acceptedFiles = value,
    defaultAcceptedFiles = defaultValue,
    maxFileSize = maxSize,
    minFileSize = minSize,
    maxFiles: givenMaxFiles,
    ...rest
  } = props;
  // The files before a change, for what it added and removed.
  const held = useRef<File[]>(acceptedFiles ?? defaultAcceptedFiles ?? []);
  if (acceptedFiles) {
    held.current = acceptedFiles;
  }
  let maxFiles = givenMaxFiles;
  if (multiple !== undefined) {
    maxFiles = multiple ? (givenMaxFiles ?? Number.POSITIVE_INFINITY) : 1;
  }
  const root = (element: HTMLDivElement | null) => {
    if (controller && element) {
      controlledUploads.set(controller, element);
    }
  };

  return (
    <ArkFileUpload.Root
      acceptedFiles={acceptedFiles}
      className={cn(
        "group/file-upload relative flex flex-col gap-3",
        className
      )}
      data-slot="file-upload"
      defaultAcceptedFiles={defaultAcceptedFiles}
      maxFileSize={maxFileSize}
      maxFiles={maxFiles}
      minFileSize={minFileSize}
      onFileAccept={(details) => {
        onFileAccept?.(details);
        const before = held.current;
        held.current = details.files;
        const added = details.files.filter((file) => !before.includes(file));
        const removed = before.filter((file) => !details.files.includes(file));
        onValueChange?.(details.files, {
          added,
          cancel: () => undefined,
          reason: added.length > 0 ? "picker" : "remove-press",
          rejected: [],
          removed,
        });
      }}
      onFileReject={(details) => {
        onFileReject?.(details);
        onReject?.(
          details.files.map(({ errors, file }) => ({
            file,
            reasons: errors.map((error) => REJECTION_REASONS[error] ?? error),
          }))
        );
      }}
      ref={controller ? root : undefined}
      {...rest}
    >
      {children}

      <ArkFileUpload.HiddenInput />
    </ArkFileUpload.Root>
  );
};

export const FileUploadTrigger = (
  props: React.ComponentProps<typeof ArkFileUpload.Trigger>
) => <ArkFileUpload.Trigger data-slot="file-upload-trigger" {...props} />;

/**
 * Lets a `FileUploadTitle` inside a dropzone name it: zag labels the dropzone
 * with `translations.dropzone` ("dropzone"), whatever its title reads.
 */
const FileUploadDropzoneTitleContext = createContext<
  ((id: string | undefined) => void) | undefined
>(undefined);

export const FileUploadDropzone = (
  props: React.ComponentProps<typeof ArkFileUpload.Dropzone>
) => {
  const { className, ...rest } = props;
  const [titleId, setTitleId] = useState<string>();

  return (
    <FileUploadDropzoneTitleContext.Provider value={setTitleId}>
      <ArkFileUpload.Dropzone
        // An `aria-label` of your own names it instead.
        aria-labelledby={rest["aria-label"] ? undefined : titleId}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-2 px-6 py-8 text-center",
          "rounded-lg border border-input border-dashed bg-transparent",
          "hover:bg-accent/50 dark:hover:bg-input/10",
          "data-cover:absolute data-cover:inset-0 data-cover:flex data-cover:items-center data-cover:justify-center",
          "data-dragging:border-primary data-dragging:bg-primary/5",
          "data-invalid:border-destructive",
          className
        )}
        data-slot="file-upload-dropzone"
        {...rest}
      />
    </FileUploadDropzoneTitleContext.Provider>
  );
};

export const FileUploadDropzoneIcon = (
  props: React.ComponentProps<typeof ark.div>
) => {
  const { className, children, ...rest } = props;

  return (
    <ark.div
      className={cn(
        "flex size-10 items-center justify-center rounded-md bg-muted text-muted-foreground",
        "group-data-dragging/file-upload:bg-primary/10 group-data-dragging/file-upload:text-primary",
        "[&_svg:not([class*='size-'])]:size-5 [&_svg]:pointer-events-none [&_svg]:shrink-0",
        className
      )}
      data-slot="file-upload-dropzone-icon"
      {...rest}
    >
      {children || <UploadIcon />}
    </ark.div>
  );
};

export const FileUploadTitle = (
  props: React.ComponentProps<typeof ark.div>
) => {
  const { className, id, ...rest } = props;
  const fallbackId = useId();
  const titleId = id ?? fallbackId;
  const nameDropzone = useContext(FileUploadDropzoneTitleContext);

  useEffect(() => {
    nameDropzone?.(titleId);
    return () => nameDropzone?.(undefined);
  }, [nameDropzone, titleId]);

  return (
    <ark.div
      className={cn("font-medium text-foreground text-sm", className)}
      data-slot="file-upload-title"
      id={titleId}
      {...rest}
    />
  );
};

export const FileUploadDescription = (
  props: React.ComponentProps<typeof ark.div>
) => {
  const { className, ...rest } = props;

  return (
    <ark.div
      className={cn("text-muted-foreground text-sm", className)}
      data-slot="file-upload-description"
      {...rest}
    />
  );
};

export const FileUploadHelper = (
  props: React.ComponentProps<typeof ark.div>
) => {
  const { className, ...rest } = props;

  return (
    <ark.div
      className={cn("text-muted-foreground text-xs", className)}
      data-slot="file-upload-dropzone-helper"
      {...rest}
    />
  );
};

export const FileUploadItemGroup = (
  props: React.ComponentProps<typeof ArkFileUpload.ItemGroup>
) => <ArkFileUpload.ItemGroup data-slot="file-upload-item-group" {...props} />;

interface FileUploadListProps
  extends Omit<React.ComponentProps<typeof ArkFileUpload.Item>, "file"> {}

export const FileUploadList = (props: FileUploadListProps) => {
  const { className, ...rest } = props;

  const fileUpload = useFileUpload();

  const files = fileUpload.acceptedFiles;

  if (files.length === 0) {
    return null;
  }

  return (
    <FileUploadItemGroup className="flex flex-col gap-2">
      {files.map((file, index) => {
        const isImage = file.type.startsWith("image/");

        const key = `${file.name}-${index}`;

        return (
          <FileUploadItem
            className={cn(
              "flex w-full items-center gap-3 rounded-lg border bg-card p-2",
              className
            )}
            file={file}
            key={key}
            {...rest}
          >
            <FileUploadItemPreview
              className="size-8"
              {...(isImage ? { type: "image/*" } : { type: ".*" })}
            >
              {isImage ? (
                <FileUploadItemPreviewImage />
              ) : (
                <FileIcon aria-hidden="true" className="size-4" />
              )}
            </FileUploadItemPreview>

            <div className="min-w-0 flex-1 overflow-hidden">
              <FileUploadItemName />
              <FileUploadItemSize />
            </div>

            {/* Named by zag after its file ("delete file report.pdf"), which
                `translations.deleteFile` rewords. */}
            <FileUploadItemDeleteTrigger asChild>
              <Button
                className="hover:bg-destructive/10 hover:text-destructive"
                size="icon-sm"
                variant="ghost"
              >
                <XIcon aria-hidden="true" />
              </Button>
            </FileUploadItemDeleteTrigger>
          </FileUploadItem>
        );
      })}
    </FileUploadItemGroup>
  );
};

type FileUploadItemProps = Omit<
  React.ComponentProps<typeof ArkFileUpload.Item>,
  "children" | "file"
> & {
  /** The row's parts, or a function of its `file` and `index`. */
  children?:
    | React.ReactNode
    | ((state: { file: File; index: number }) => React.ReactNode);
  /**
   * The file it shows. Left out, as UI SDK's item, it's the row drawn for
   * each file the upload holds.
   */
  file?: File;
};

export const FileUploadItem = (props: FileUploadItemProps) => {
  const { className, children, file, ...rest } = props;
  const { acceptedFiles } = useArkFileUploadContext();
  const contentOf = (each: File, index: number) =>
    typeof children === "function" ? children({ file: each, index }) : children;
  const row = (each: File, index: number, key?: string) => (
    <ArkFileUpload.Item
      className={cn("relative inline-flex", className)}
      data-slot="file-upload-item"
      file={each}
      key={key}
      {...rest}
    >
      {contentOf(each, index)}
    </ArkFileUpload.Item>
  );

  if (file) {
    return row(file, acceptedFiles.indexOf(file));
  }
  return acceptedFiles.map((each, index) =>
    row(each, index, `${each.name}-${each.size}-${each.lastModified}-${index}`)
  );
};

export const FileUploadItemPreview = (
  props: React.ComponentProps<typeof ArkFileUpload.ItemPreview>
) => {
  const { className, ...rest } = props;

  return (
    <ArkFileUpload.ItemPreview
      className={cn(
        "flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-muted-foreground",
        "[&_svg]:size-4",
        className
      )}
      data-slot="file-upload-item-preview"
      {...rest}
    />
  );
};

export const FileUploadItemPreviewImage = (
  props: React.ComponentProps<typeof ArkFileUpload.ItemPreviewImage>
) => {
  const { className, ...rest } = props;

  return (
    <ArkFileUpload.ItemPreviewImage
      className={cn(
        "aspect-square size-full rounded-[inherit] object-cover",
        className
      )}
      data-slot="file-upload-item-preview-image"
      {...rest}
    />
  );
};

export const FileUploadItemName = (
  props: React.ComponentProps<typeof ArkFileUpload.ItemName>
) => {
  const { className, ...rest } = props;

  return (
    <ArkFileUpload.ItemName
      className={cn(
        "truncate font-medium text-sm",
        "min-w-0",
        "overflow-hidden",
        className
      )}
      data-slot="file-upload-item-name"
      {...rest}
    />
  );
};

export const FileUploadItemSize = (
  props: React.ComponentProps<typeof ArkFileUpload.ItemSizeText>
) => {
  const { className, ...rest } = props;

  return (
    <ArkFileUpload.ItemSizeText
      className={cn("text-muted-foreground text-xs", className)}
      data-slot="file-upload-item-size"
      {...rest}
    />
  );
};

export const FileUploadItemDeleteTrigger = (
  props: React.ComponentProps<typeof ArkFileUpload.ItemDeleteTrigger>
) => (
  <ArkFileUpload.ItemDeleteTrigger
    data-slot="file-upload-item-delete-trigger"
    {...props}
  />
);

export const FileUploadClearTrigger = (
  props: React.ComponentProps<typeof ArkFileUpload.ClearTrigger>
) => (
  <ArkFileUpload.ClearTrigger
    data-slot="file-upload-clear-trigger"
    {...props}
  />
);

export const FileUploadRootProvider = (
  props: React.ComponentProps<typeof ArkFileUpload.RootProvider>
) => (
  <ArkFileUpload.RootProvider
    data-slot="file-upload-root-provider"
    {...props}
  />
);
