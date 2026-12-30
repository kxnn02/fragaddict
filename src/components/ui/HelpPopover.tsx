'use client';

import { Popover } from '@base-ui/react/popover';
import { Question } from '@phosphor-icons/react';

type HelpPopoverProps = {
  topic: string;
  label: string;
  title: string;
  body: string;
  side?: 'top' | 'bottom' | 'left' | 'right';
  align?: 'start' | 'center' | 'end';
};

/**
 * Lightweight, keyboard-accessible contextual `?` help popover built on
 * `@base-ui/react/popover` in Gallery Monochrome (ADR-0006, #52).
 */
export function HelpPopover({
  topic,
  label,
  title,
  body,
  side = 'top',
  align = 'start',
}: HelpPopoverProps) {
  return (
    <Popover.Root>
      <Popover.Trigger
        type="button"
        className="help-popover-trigger"
        aria-label={label}
        data-help-trigger={topic}
      >
        <Question size={13} weight="light" aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          className="help-popover-positioner"
          side={side}
          align={align}
          sideOffset={6}
          collisionPadding={12}
        >
          <Popover.Popup
            className="help-popover-popup"
            data-help-popover={topic}
          >
            <Popover.Title className="help-popover-title">{title}</Popover.Title>
            <Popover.Description className="help-popover-body">
              {body}
            </Popover.Description>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
