
# SuggestedMetricDto


## Properties

Name | Type
------------ | -------------
`table` | string
`name` | string
`label` | string
`aggregation` | string
`column` | string

## Example

```typescript
import type { SuggestedMetricDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "table": null,
  "name": null,
  "label": null,
  "aggregation": null,
  "column": null,
} satisfies SuggestedMetricDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as SuggestedMetricDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


