
# DataProductConsumersDto


## Properties

Name | Type
------------ | -------------
`days` | number
`downstream` | [Array&lt;DataProductDownstreamDto&gt;](DataProductDownstreamDto.md)
`connections` | [Array&lt;DataProductConnectionUseDto&gt;](DataProductConnectionUseDto.md)
`agents` | [Array&lt;DataProductAgentReadDto&gt;](DataProductAgentReadDto.md)
`reads` | number

## Example

```typescript
import type { DataProductConsumersDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "days": null,
  "downstream": null,
  "connections": null,
  "agents": null,
  "reads": null,
} satisfies DataProductConsumersDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as DataProductConsumersDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


