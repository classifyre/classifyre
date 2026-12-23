
# AssetPairLineageDto


## Properties

Name | Type
------------ | -------------
`state` | string
`relation` | string
`sharedRoots` | Array&lt;string&gt;
`aDegree` | number
`bDegree` | number

## Example

```typescript
import type { AssetPairLineageDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "state": null,
  "relation": null,
  "sharedRoots": null,
  "aDegree": null,
  "bDegree": null,
} satisfies AssetPairLineageDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as AssetPairLineageDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


