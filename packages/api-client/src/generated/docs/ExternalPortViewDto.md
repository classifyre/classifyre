
# ExternalPortViewDto


## Properties

Name | Type
------------ | -------------
`targetAssetId` | string
`targetTable` | string
`columns` | Array&lt;string&gt;
`transformationUrl` | string
`linkedAsset` | [ExternalPortUpstreamDto](ExternalPortUpstreamDto.md)
`lineageCoverage` | string
`builtFrom` | [Array&lt;ExternalPortUpstreamDto&gt;](ExternalPortUpstreamDto.md)

## Example

```typescript
import type { ExternalPortViewDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "targetAssetId": null,
  "targetTable": null,
  "columns": null,
  "transformationUrl": null,
  "linkedAsset": null,
  "lineageCoverage": null,
  "builtFrom": null,
} satisfies ExternalPortViewDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ExternalPortViewDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


