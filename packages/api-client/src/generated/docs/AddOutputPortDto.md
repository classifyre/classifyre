
# AddOutputPortDto


## Properties

Name | Type
------------ | -------------
`portName` | string
`displayName` | string
`description` | string
`portType` | string
`external` | [ExternalPortSpecDto](ExternalPortSpecDto.md)
`workflow` | [WorkflowPortSpecDto](WorkflowPortSpecDto.md)
`publish` | boolean
`sqlDefinition` | string
`spec` | object
`isRequiredForHealth` | boolean
`owningGroupId` | string
`sampleQueries` | [Array&lt;OutputPortSampleQueryDto&gt;](OutputPortSampleQueryDto.md)
`context` | [DataProductContextDto](DataProductContextDto.md)

## Example

```typescript
import type { AddOutputPortDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "portName": null,
  "displayName": null,
  "description": null,
  "portType": null,
  "external": null,
  "workflow": null,
  "publish": null,
  "sqlDefinition": null,
  "spec": null,
  "isRequiredForHealth": null,
  "owningGroupId": null,
  "sampleQueries": null,
  "context": null,
} satisfies AddOutputPortDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as AddOutputPortDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


