
# DataProductColumnDto


## Properties

Name | Type
------------ | -------------
`name` | string
`type` | string
`floor` | string
`from` | [Array&lt;DataProductUpstreamColumnDto&gt;](DataProductUpstreamColumnDto.md)
`upstreams` | [Array&lt;DataProductUpstreamColumnDto&gt;](DataProductUpstreamColumnDto.md)
`traced` | boolean
`transform` | string

## Example

```typescript
import type { DataProductColumnDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "name": null,
  "type": null,
  "floor": null,
  "from": null,
  "upstreams": null,
  "traced": null,
  "transform": null,
} satisfies DataProductColumnDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as DataProductColumnDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


