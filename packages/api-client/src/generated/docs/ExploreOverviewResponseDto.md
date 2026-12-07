
# ExploreOverviewResponseDto


## Properties

Name | Type
------------ | -------------
`total` | number
`ranked` | boolean
`expanded` | Array&lt;string&gt;
`nodes` | [Array&lt;ExploreOverviewNodeDto&gt;](ExploreOverviewNodeDto.md)
`edges` | [Array&lt;ExploreOverviewEdgeDto&gt;](ExploreOverviewEdgeDto.md)

## Example

```typescript
import type { ExploreOverviewResponseDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "total": null,
  "ranked": null,
  "expanded": null,
  "nodes": null,
  "edges": null,
} satisfies ExploreOverviewResponseDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ExploreOverviewResponseDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


