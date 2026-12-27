
# SemanticsCheckDto


## Properties

Name | Type
------------ | -------------
`status` | string
`current` | boolean
`startedAt` | string
`finishedAt` | string
`problems` | [Array&lt;SemanticProblemDto&gt;](SemanticProblemDto.md)
`tables` | [Array&lt;CheckedTableDto&gt;](CheckedTableDto.md)
`links` | [Array&lt;CheckedLinkDto&gt;](CheckedLinkDto.md)
`metrics` | [Array&lt;CheckedMetricDto&gt;](CheckedMetricDto.md)
`groups` | [Array&lt;CheckedGroupDto&gt;](CheckedGroupDto.md)

## Example

```typescript
import type { SemanticsCheckDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "status": null,
  "current": null,
  "startedAt": null,
  "finishedAt": null,
  "problems": null,
  "tables": null,
  "links": null,
  "metrics": null,
  "groups": null,
} satisfies SemanticsCheckDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as SemanticsCheckDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


