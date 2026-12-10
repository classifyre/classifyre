
# AgentTemplatesResponseDto


## Properties

Name | Type
------------ | -------------
`templates` | [Array&lt;AgentTemplateDto&gt;](AgentTemplateDto.md)
`actionGroups` | [Array&lt;AgentActionGroupDto&gt;](AgentActionGroupDto.md)
`events` | [Array&lt;AgentTriggerEventDto&gt;](AgentTriggerEventDto.md)

## Example

```typescript
import type { AgentTemplatesResponseDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "templates": null,
  "actionGroups": null,
  "events": null,
} satisfies AgentTemplatesResponseDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as AgentTemplatesResponseDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


