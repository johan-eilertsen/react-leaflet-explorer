import type { ComponentProps } from "react"
import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox"
import { IconCheck, IconChevronDown, IconX } from "@tabler/icons-react"
import { cn } from "@/lib/utils"

const Combobox = ComboboxPrimitive.Root

function partClasses<State>(base: string, extra?: string | ((state: State) => string | undefined)) {
  return typeof extra === "function" ? (state: State) => cn(base, extra(state)) : cn(base, extra)
}

function ComboboxInputGroup({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="combobox-input-group"
      role="group"
      className={cn("flex h-[var(--control-height-default,calc(var(--spacing)*8))] min-w-0 items-center rounded-lg border border-input bg-transparent focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 has-aria-invalid:border-destructive has-aria-invalid:ring-3 has-aria-invalid:ring-destructive/20 has-[[data-slot=combobox-input]:disabled]:opacity-50 dark:bg-input/30", className)}
      {...props}
    />
  )
}

function ComboboxInput({ className, ...props }: ComboboxPrimitive.Input.Props) {
  return (
    <ComboboxPrimitive.Input
      data-slot="combobox-input"
      className={partClasses("h-full w-full min-w-0 flex-1 bg-transparent px-2.5 text-base/5 md:not-any-pointer-coarse:text-sm outline-none placeholder:text-sm placeholder:text-muted-foreground disabled:cursor-not-allowed", className)}
      {...props}
    />
  )
}

const actionClasses = "mx-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"

function ComboboxTrigger({ className, children = <IconChevronDown aria-hidden="true" className="size-4" />, ...props }: ComboboxPrimitive.Trigger.Props) {
  return (
    <ComboboxPrimitive.Trigger data-slot="combobox-trigger" className={partClasses(actionClasses, className)} {...props}>
      {children}
    </ComboboxPrimitive.Trigger>
  )
}

function ComboboxClear({ className, children = <IconX aria-hidden="true" className="size-4" />, ...props }: ComboboxPrimitive.Clear.Props) {
  return (
    <ComboboxPrimitive.Clear data-slot="combobox-clear" className={partClasses(actionClasses, className)} {...props}>
      {children}
    </ComboboxPrimitive.Clear>
  )
}

function ComboboxContent({ className, container, positionerProps, ...props }: ComboboxPrimitive.Popup.Props & {
  container?: ComboboxPrimitive.Portal.Props["container"]
  positionerProps?: Omit<ComboboxPrimitive.Positioner.Props, "children">
}) {
  const { className: positionerClassName, ...positioner } = positionerProps ?? {}
  return (
    <ComboboxPrimitive.Portal container={container}>
      <ComboboxPrimitive.Positioner side="bottom" sideOffset={4} align="start" {...positioner} className={partClasses("isolate z-50", positionerClassName)}>
        <ComboboxPrimitive.Popup
          data-slot="combobox-content"
          className={partClasses("relative flex max-h-(--available-height) w-(--anchor-width) max-w-(--available-width) flex-col overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10", className)}
          {...props}
        />
      </ComboboxPrimitive.Positioner>
    </ComboboxPrimitive.Portal>
  )
}

function ComboboxList<Item>({ className, ...props }: Omit<ComboboxPrimitive.List.Props, "children"> & {
  children?: React.ReactNode | ((item: Item, index: number) => React.ReactNode)
}) {
  return (
    <ComboboxPrimitive.List
      data-slot="combobox-list"
      className={partClasses("min-h-0 max-h-60 scroll-py-1 overflow-y-auto overscroll-contain p-1 data-empty:p-0", className)}
      {...props}
    />
  )
}

function ComboboxItem({ className, ...props }: ComboboxPrimitive.Item.Props) {
  return (
    <ComboboxPrimitive.Item
      data-slot="combobox-item"
      className={partClasses("relative flex w-full cursor-default items-center gap-2 rounded-md py-1 pr-8 pl-1.5 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0", className)}
      {...props}
    />
  )
}

function ComboboxItemIndicator({ className, children = <IconCheck aria-hidden="true" className="size-4" />, ...props }: ComboboxPrimitive.ItemIndicator.Props) {
  return (
    <ComboboxPrimitive.ItemIndicator
      data-slot="combobox-item-indicator"
      className={partClasses("pointer-events-none absolute right-2 flex size-4 items-center justify-center", className)}
      {...props}
    >
      {children}
    </ComboboxPrimitive.ItemIndicator>
  )
}

function ComboboxEmpty({ className, ...props }: ComboboxPrimitive.Empty.Props) {
  return (
    <ComboboxPrimitive.Empty
      data-slot="combobox-empty"
      className={partClasses("px-2 py-2 text-center text-sm text-muted-foreground empty:p-0", className)}
      {...props}
    />
  )
}

export {
  Combobox,
  ComboboxClear,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxInputGroup,
  ComboboxItem,
  ComboboxItemIndicator,
  ComboboxList,
  ComboboxTrigger,
}
