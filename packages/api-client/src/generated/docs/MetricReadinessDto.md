
# MetricReadinessDto


## Properties

Name | Type
------------ | -------------
`state` | [MetricReadinessState](MetricReadinessState.md)
`code` | string
`portId` | string
`column` | string

## Example

```typescript
import type { MetricReadinessDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "state": null,
  "code": null,
  "portId": null,
  "column": null,
} satisfies MetricReadinessDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as MetricReadinessDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


