"use client"

import * as React from "react"
import * as ToggleGroupPrimitive from "@radix-ui/react-toggle-group"
import { type VariantProps } from "class-variance-authority"

import { toggleVariants } from "@/components/ui/toggle"
import { cn } from "@/lib/utils"

const ToggleGroupContext = React.createContext<VariantProps<typeof toggleVariants>>({
  size: "default",
  variant: "default",
})

/* Radix 的 Root / Item 是 single / multiple 的联合类型，直接展开 props 会让 TS
   在 JSX 上挑 “type / value 缺失”。收敛成 ComponentType<AnyProps> 转发即可，
   行为完全由调用方传入的 type 决定。 */
type AnyProps = Record<string, unknown> & {
  className?: string
  children?: React.ReactNode
}

const RootPrimitive = ToggleGroupPrimitive.Root as unknown as React.ComponentType<AnyProps>
const ItemPrimitive = ToggleGroupPrimitive.Item as unknown as React.ComponentType<AnyProps>

type ToggleGroupProps = AnyProps & VariantProps<typeof toggleVariants>

export function ToggleGroup({ className, variant, size, children, ...props }: ToggleGroupProps) {
  return (
    <RootPrimitive
      className={cn("flex items-center justify-center gap-1", className)}
      {...props}
    >
      <ToggleGroupContext.Provider value={{ variant, size }}>
        {children}
      </ToggleGroupContext.Provider>
    </RootPrimitive>
  )
}

type ToggleGroupItemProps = AnyProps & VariantProps<typeof toggleVariants>

export function ToggleGroupItem({
  className,
  children,
  variant,
  size,
  ...props
}: ToggleGroupItemProps) {
  const context = React.useContext(ToggleGroupContext)

  return (
    <ItemPrimitive
      className={cn(
        toggleVariants({
          variant: context.variant || variant,
          size: context.size || size,
        }),
        className
      )}
      {...props}
    >
      {children}
    </ItemPrimitive>
  )
}
