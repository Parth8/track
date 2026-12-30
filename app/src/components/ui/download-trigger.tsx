"use client";

import {
  type ComponentProps,
  cloneElement,
  isValidElement,
  type MouseEvent,
  type MouseEventHandler,
  type ReactElement,
} from "react";

type DownloadData =
  | Blob
  | Promise<Blob | string>
  | string
  | (() => Blob | Promise<Blob | string> | string);

interface DownloadTriggerProps extends ComponentProps<"button"> {
  /** Renders your child element as the trigger, with this part's behavior. */
  asChild?: boolean;
  /**
   * What to download: a `Blob` or a string, a promise of one, or a function
   * that returns either.
   */
  data: DownloadData;
  /** The name the file saves under, such as `notes.txt`. */
  fileName: string;
  /** The file's type when `data` is a string, such as `application/json`. */
  mimeType?: string;
}

const resolveData = async (data: DownloadData, mimeType: string) => {
  const value = typeof data === "function" ? await data() : await data;
  return value instanceof Blob ? value : new Blob([value], { type: mimeType });
};

export const DownloadTrigger = (props: DownloadTriggerProps) => {
  const {
    asChild,
    children,
    data,
    fileName,
    mimeType = "text/plain",
    onClick,
    ...rest
  } = props;

  const download = async (event: MouseEvent<HTMLButtonElement>) => {
    onClick?.(event);
    if (event.defaultPrevented) {
      return;
    }
    const blob = await resolveData(data, mimeType);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (asChild && isValidElement(children)) {
    const child = children as ReactElement<{
      onClick?: MouseEventHandler<HTMLButtonElement>;
    }>;
    const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
      child.props.onClick?.(event);
      download(event);
    };

    return cloneElement(child, {
      ...rest,
      onClick: handleClick,
    });
  }

  return (
    <button
      data-slot="download-trigger"
      type="button"
      {...rest}
      onClick={download}
    >
      {children}
    </button>
  );
};
