
# ProductMetricDto


## Properties

Name | Type
------------ | -------------
`id` | string
`reference` | string
`name` | string
`label` | string
`description` | string
`table` | string
`unit` | string
`format` | [MetricFormat](MetricFormat.md)
`decimals` | number
`betterWhen` | [MetricBetterWhen](MetricBetterWhen.md)
`termId` | string
`calculation` | { [key: string]: any; }
`sql` | string
`readiness` | [MetricReadinessDto](MetricReadinessDto.md)
`splitBy` | Array&lt;string&gt;

## Example

```typescript
import type { ProductMetricDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "reference": null,
  "name": null,
  "label": null,
  "description": null,
  "table": null,
  "unit": null,
  "format": null,
  "decimals": null,
  "betterWhen": null,
  "termId": null,
  "calculation": null,
  "sql": null,
  "readiness": null,
  "splitBy": null,
} satisfies ProductMetricDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ProductMetricDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


