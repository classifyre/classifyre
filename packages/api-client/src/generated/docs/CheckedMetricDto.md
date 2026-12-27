
# CheckedMetricDto


## Properties

Name | Type
------------ | -------------
`id` | string
`sql` | string
`value` | [CheckedMetricDtoValue](CheckedMetricDtoValue.md)
`valueHidden` | boolean

## Example

```typescript
import type { CheckedMetricDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "sql": null,
  "value": null,
  "valueHidden": null,
} satisfies CheckedMetricDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as CheckedMetricDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


