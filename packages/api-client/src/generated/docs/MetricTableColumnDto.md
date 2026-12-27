
# MetricTableColumnDto


## Properties

Name | Type
------------ | -------------
`name` | string
`type` | string
`label` | string
`description` | string
`isDate` | boolean
`mask` | string
`canGroup` | boolean

## Example

```typescript
import type { MetricTableColumnDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "name": null,
  "type": null,
  "label": null,
  "description": null,
  "isDate": null,
  "mask": null,
  "canGroup": null,
} satisfies MetricTableColumnDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as MetricTableColumnDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


