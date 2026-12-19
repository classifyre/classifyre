
# UpdateOutputPortDto


## Properties

Name | Type
------------ | -------------
`displayName` | string
`description` | string
`sqlDefinition` | string
`external` | [ExternalPortSpecDto](ExternalPortSpecDto.md)
`owningGroupId` | string
`isRequiredForHealth` | boolean
`sqlGatewayOverride` | boolean
`sampleQueries` | [Array&lt;OutputPortSampleQueryDto&gt;](OutputPortSampleQueryDto.md)
`context` | [DataProductContextDto](DataProductContextDto.md)

## Example

```typescript
import type { UpdateOutputPortDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "displayName": null,
  "description": null,
  "sqlDefinition": null,
  "external": null,
  "owningGroupId": null,
  "isRequiredForHealth": null,
  "sqlGatewayOverride": null,
  "sampleQueries": null,
  "context": null,
} satisfies UpdateOutputPortDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as UpdateOutputPortDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


