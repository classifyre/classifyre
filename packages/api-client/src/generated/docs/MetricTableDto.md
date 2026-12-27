
# MetricTableDto


## Properties

Name | Type
------------ | -------------
`id` | string
`name` | string
`label` | string
`sqlName` | string
`assetId` | string
`access` | string
`rowFiltered` | boolean
`key` | Array&lt;string&gt;
`timeColumn` | string
`columns` | [Array&lt;MetricTableColumnDto&gt;](MetricTableColumnDto.md)
`holds` | [HoldsDto](HoldsDto.md)

## Example

```typescript
import type { MetricTableDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "name": null,
  "label": null,
  "sqlName": null,
  "assetId": null,
  "access": null,
  "rowFiltered": null,
  "key": null,
  "timeColumn": null,
  "columns": null,
  "holds": null,
} satisfies MetricTableDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as MetricTableDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


