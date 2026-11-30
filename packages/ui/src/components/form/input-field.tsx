import type { ComponentProps, ReactNode } from "react"
import type { FieldPath, FieldValues } from "react-hook-form"
import { cn } from "../../lib/utils"
import { Input } from "../ui/input"
import { FormFieldWrapper } from "./field-wrapper"

type InputFieldProps<T extends FieldValues> = ComponentProps<"input"> & {
  name: FieldPath<T>
  label?: string
  description?: string
  descriptionType?: "inline" | "tooltip"
  formItemClassName?: string
  hideMessage?: boolean
  /**
   * Optional leading glyph rendered inside the field. Purely decorative, so it
   * is hidden from assistive tech and does not swallow clicks — the label still
   * carries the meaning.
   */
  icon?: ReactNode
}

export function InputField<T extends FieldValues>({
  name,
  label,
  required,
  description,
  descriptionType = "inline",
  formItemClassName,
  hideMessage,
  icon,
  className,
  ...props
}: InputFieldProps<T>) {
  return (
    <FormFieldWrapper
      description={description}
      descriptionType={descriptionType}
      formItemClassName={formItemClassName}
      hideMessage={hideMessage}
      label={label}
      name={name}
      required={required}
    >
      {(field) => {
        const input = (
          <Input
            {...props}
            {...field}
            className={cn(icon ? "ps-9" : undefined, className)}
            value={field.value ?? ""}
          />
        )
        if (!icon) {
          return input
        }
        return (
          <div className="relative">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 start-3 flex items-center text-muted-foreground [&_svg]:size-4"
            >
              {icon}
            </span>
            {input}
          </div>
        )
      }}
    </FormFieldWrapper>
  )
}
