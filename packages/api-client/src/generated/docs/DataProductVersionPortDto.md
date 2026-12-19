
# DataProductVersionPortDto


## Properties

Name | Type
------------ | -------------
`id` | string
`portName` | string
`displayName` | string
`sqlName` | string
`assetId` | string
`sql` | string
`columns` | [Array&lt;DataProductVersionColumnDto&gt;](DataProductVersionColumnDto.md)
`inputs` | [Array&lt;DataProductVersionInputDto&gt;](DataProductVersionInputDto.md)

## Example

```typescript
import type { DataProductVersionPortDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "portName": null,
  "displayName": null,
  "sqlName": null,
  "assetId": null,
  "sql": null,
  "columns": null,
  "inputs": null,
} satisfies DataProductVersionPortDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as DataProductVersionPortDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


