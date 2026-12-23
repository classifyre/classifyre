
# ExploreOverviewNodeDto


## Properties

Name | Type
------------ | -------------
`key` | string
`kind` | string
`label` | string
`sourceId` | string
`sourceName` | string
`schema` | string
`assetId` | string
`assetType` | string
`total` | number
`connected` | number
`findings` | number
`upstream` | number
`downstream` | number
`outside` | boolean

## Example

```typescript
import type { ExploreOverviewNodeDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "key": null,
  "kind": null,
  "label": null,
  "sourceId": null,
  "sourceName": null,
  "schema": null,
  "assetId": null,
  "assetType": null,
  "total": null,
  "connected": null,
  "findings": null,
  "upstream": null,
  "downstream": null,
  "outside": null,
} satisfies ExploreOverviewNodeDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ExploreOverviewNodeDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


