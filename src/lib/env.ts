import {
    createEnvReader,
    EmptyStringPolicy,
    NumberParsing,
    RangePolicy,
} from '@johannes.latzel/env';

/** Shared BookStack environment reader. */
export const env = createEnvReader({
    emptyString: EmptyStringPolicy.Unset,
    numberParsing: NumberParsing.Strict,
    rangePolicy: RangePolicy.Fallback,
});
