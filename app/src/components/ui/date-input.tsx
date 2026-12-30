/**
 * A date field with a calendar icon, using the browser's date picker.
 */
import { CalendarIcon } from "lucide-react";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";

const DateInput = () => (
  <Field className="w-full max-w-sm">
    <FieldLabel htmlFor="date-birth">Date of Birth</FieldLabel>
    <InputGroup className="bg-background">
      <InputGroupInput id="date-birth" type="date" />
      <InputGroupAddon>
        <CalendarIcon aria-hidden="true" />
      </InputGroupAddon>
    </InputGroup>
  </Field>
);

export default DateInput;
