
# ExternalTargetDto


## Properties

Name | Type
------------ | -------------
`assetId` | string
`sqlName` | string
`columns` | [Array&lt;ExternalTargetColumnDto&gt;](ExternalTargetColumnDto.md)
`lineageCoverage` | string
`builtFrom` | [Array&lt;ExternalPortUpstreamDto&gt;](ExternalPortUpstreamDto.md)
`warnings` | Array&lt;string&gt;
`builders` | [Array&lt;ExternalPortUpstreamDto&gt;](ExternalPortUpstreamDto.md)

## Example

```typescript
import type { ExternalTargetDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "assetId": null,
  "sqlName": null,
  "columns": null,
  "lineageCoverage": null,
  "builtFrom": null,
  "warnings": null,
  "builders": null,
} satisfies ExternalTargetDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ExternalTargetDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


