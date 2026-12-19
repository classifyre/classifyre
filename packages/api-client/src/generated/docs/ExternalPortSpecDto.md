
# ExternalPortSpecDto


## Properties

Name | Type
------------ | -------------
`targetAssetId` | string
`columns` | Array&lt;string&gt;
`transformationUrl` | string
`linkedAssetId` | string

## Example

```typescript
import type { ExternalPortSpecDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "targetAssetId": null,
  "columns": null,
  "transformationUrl": null,
  "linkedAssetId": null,
} satisfies ExternalPortSpecDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ExternalPortSpecDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


