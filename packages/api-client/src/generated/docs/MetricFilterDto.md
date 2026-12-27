
# MetricFilterDto


## Properties

Name | Type
------------ | -------------
`column` | string
`op` | [MetricFilterOp](MetricFilterOp.md)
`values` | [Array&lt;RowConditionDtoValuesInner&gt;](RowConditionDtoValuesInner.md)

## Example

```typescript
import type { MetricFilterDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "column": customers.region,
  "op": null,
  "values": null,
} satisfies MetricFilterDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as MetricFilterDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


