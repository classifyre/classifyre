
# ExploreColumnEdgeDto


## Properties

Name | Type
------------ | -------------
`id` | string
`fromId` | string
`fromType` | string
`fromLabel` | string
`toId` | string
`toLabel` | string
`method` | string
`confidence` | number
`mappings` | [Array&lt;ExploreFieldMappingDto&gt;](ExploreFieldMappingDto.md)
`sql` | string

## Example

```typescript
import type { ExploreColumnEdgeDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "fromId": null,
  "fromType": null,
  "fromLabel": null,
  "toId": null,
  "toLabel": null,
  "method": null,
  "confidence": null,
  "mappings": null,
  "sql": null,
} satisfies ExploreColumnEdgeDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ExploreColumnEdgeDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


