
# ExploreFieldMappingDto


## Properties

Name | Type
------------ | -------------
`downstream` | string
`upstreams` | Array&lt;string&gt;
`transform` | string
`steps` | Array&lt;string&gt;
`type` | string

## Example

```typescript
import type { ExploreFieldMappingDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "downstream": null,
  "upstreams": null,
  "transform": null,
  "steps": null,
  "type": null,
} satisfies ExploreFieldMappingDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ExploreFieldMappingDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


